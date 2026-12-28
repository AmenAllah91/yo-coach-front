import { ExerciseFilterBarComponent } from '@shared/components/body-map/exercise-filter-bar.component';
import { BodyFilter, BodyMapExercise, EMPTY_BODY_FILTER, matchesBodyFilter } from '@shared/components/body-map/body-map-rules';
import { WriteActionDirective } from 'app/shared/subscription/write-action.directive';
import { YoFallbackDirective } from 'app/shared/yo-fallback.directive';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';
import { FeatherModule } from 'angular-feather';
import { YouTubePlayerModule } from '@angular/youtube-player';
import { ExerciseService } from '../../service/exercise.service';
import { TeamSpaceService } from '../../service/team-space.service';
import { AuthService } from '../../config/auth.service';
import { ScrollLoaderComponent } from '../scroll-loader/scroll-loader.component';
import { EnumResponse, Exercise } from '@shared/models/exercice.models';
import { catchError, firstValueFrom, forkJoin, of } from 'rxjs';
import { DocumentService } from '../../service/document.service';
import { exerciseErrors, exerciseMediaError, youtubeVideoId } from './exercise-validation';
import { isVideoPoster, posterFromVideo } from '@shared/media/video-poster';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastService } from 'app/service/toast.service';
import { ExerciseOwnerFilter, exerciseEquipment, exerciseExistsError, exerciseTypeHintKey, filterExercises, sameExerciseName } from './exercise-library-rules';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { CLOSE_UNSAVED, LeavesUnsavedChanges, warnBeforeUnload } from '../../config/guard/unsaved-changes.guard';
import { AuthorTagComponent } from '@shared/components/team-library/author-tag.component';
import { MineFilterComponent } from '@shared/components/team-library/mine-filter.component';
import { TeamLibraryService } from 'app/service/team-library.service';

@Component({
  selector: 'app-exercise-library',
  standalone: true,
  imports: [ExerciseFilterBarComponent, WriteActionDirective, YoFallbackDirective, 
    CommonModule,
    FormsModule,
    HttpClientModule,
    FeatherModule,
    YouTubePlayerModule,
    ScrollLoaderComponent,
    TranslateModule,
    AuthorTagComponent,
    MineFilterComponent,
  ],
  templateUrl: './exercise-library.component.html',
  styleUrls: [
    './exercise-library.component.scss',
    '../../shared/styles/video-player.scss',
  ],
})
export class ExerciseLibraryComponent implements OnInit, OnDestroy, LeavesUnsavedChanges {
  selectedExercise: string | null = null;
  showCreateModal = false;
  showExerciseSelectModal = false;
  showDeleteModal = false;
  exerciseToDelete: Exercise | null = null;
  videoPlayerWidth = 640;
  videoPlayerHeight = 360;
  private videoResizeObserver: ResizeObserver | null = null;
  private layoutBackButton: HTMLElement | null = null;
  private layoutBackButtonDisplay = '';
  private layoutBackButtonTimer: ReturnType<typeof setTimeout> | null = null;

  @ViewChild('videoWrapper')
  set videoWrapper(element: ElementRef<HTMLElement> | undefined) {
    this.videoResizeObserver?.disconnect();
    this.videoResizeObserver = null;

    if (!element) return;

    const wrapper = element.nativeElement;
    this.updateVideoPlayerSize(wrapper);
    setTimeout(() => this.updateVideoPlayerSize(wrapper));

    this.videoResizeObserver = new ResizeObserver(() => {
      this.updateVideoPlayerSize(wrapper);
    });
    this.videoResizeObserver.observe(wrapper);
  }

  isSaving = false;
  touched = new Set<string>();
  imageFile: File | null = null;
  videoFile: File | null = null;
  imagePreview = '';
  /** The image was taken from the chosen video (shared/media/video-poster.ts), not chosen by the coach. */
  imageFromVideo = false;
  /** The picture being taken from the video: the save waits for it. */
  private posterPending: Promise<void> | null = null;
  uploadedImageUrl = '';
  uploadedVideoUrl = '';
  attachmentErrors: Record<string, string> = {};
  saveError = '';

  get formErrors(): Record<string, string> {
    return { ...exerciseErrors({ name: this.exerciseName, type: this.exerciseType, equipment: this.equipment, muscle: this.muscle, description: this.exerciseDescription, youtube: this.videoLink, hasVideo: !!(this.videoFile || this.uploadedVideoUrl), existingNames: this.myExercisesForTemplateFilter.filter(e => e.id !== this.editingExercise?.id).map(e => e.name) }), ...this.attachmentErrors };
  }

  get canSave(): boolean {
    return !this.isSaving && !this.isLoading && Object.keys(this.formErrors).length === 0;
  }

  touch(field: string) {
    this.touched.add(field);
    delete this.attachmentErrors[field];
  }

  fieldError(field: string): string {
    const error = this.formErrors[field] || '';
    const visible = this.touched.has(field) || (error === 'EX_VALID_VIDEO_EXCLUSIVE' && (this.touched.has('video') || this.touched.has('youtube')));
    return visible ? error : '';
  }

  selectAttachment(event: Event, kind: 'image' | 'video') {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.selectFileAttachment(file, kind);
    input.value = '';
  }

  dropAttachment(event: DragEvent, kind: 'image' | 'video') {
    event.preventDefault();
    const file = event.dataTransfer?.files[0];
    if (file) this.selectFileAttachment(file, kind);
  }

  private selectFileAttachment(file: File, kind: 'image' | 'video') {
    if (this.isSaving) return;
    this.touched.add(kind);
    delete this.attachmentErrors[kind];
    const error = exerciseMediaError(file, kind);
    if (error) this.attachmentErrors[kind] = error;
    this.clearAttachment(kind, false);
    if (!this.attachmentErrors[kind]) {
      if (kind === 'image') { this.imageFile = file; this.imagePreview = URL.createObjectURL(file); }
      else {
        this.videoFile = file;
        this.posterPending = this.takePosterFrom(file);
      }
    }
  }

  /**
   * No image of the coach's own: the picture of the video becomes the exercise's image, shown in the form
   * (the coach can still choose another one). A picture taken from an older video is replaced.
   */
  private async takePosterFrom(video: File): Promise<void> {
    const ownImage = (this.imageFile && !this.imageFromVideo) || (this.uploadedImageUrl && !isVideoPoster(this.uploadedImageUrl));
    const existing = this.keptSavedImage;
    // A YouTube picture belonged to the link the exercise had before: it gives way too.
    if (ownImage || (existing && !this.isAutoImage(existing))) return;
    const poster = await posterFromVideo(video);
    // Meanwhile the coach may have chosen an image, or another video.
    if (!poster || this.videoFile !== video || (this.imageFile && !this.imageFromVideo)) return;
    this.clearAttachment('image', false);
    this.imageFile = poster;
    this.imagePreview = URL.createObjectURL(poster);
    this.imageFromVideo = true;
  }

  clearAttachment(kind: 'image' | 'video', clearError = true) {
    if (kind === 'image') {
      if (this.imagePreview) URL.revokeObjectURL(this.imagePreview);
      this.imagePreview = ''; this.imageFile = null; this.uploadedImageUrl = ''; this.imageFromVideo = false;
    } else {
      this.videoFile = null; this.uploadedVideoUrl = '';
      // The picture of a video that is no longer there goes with it.
      if (this.imageFromVideo) this.clearAttachment('image', false);
    }
    if (clearError) delete this.attachmentErrors[kind];
  }

  exerciseName = '';
  exerciseType = '';
  /** Equipment chosen, several possible (2026-12-17): the first one is the main one. */
  equipmentChoice: string[] = [];
  get equipment(): string { return this.equipmentChoice[0] ?? ''; }
  muscle = '';
  /** Muscles also worked, besides the main one (optional). */
  secondaryMuscles: string[] = [];
  videoLink = '';
  exerciseDescription = '';
  searchTerm = '';

  allExercises: Exercise[] = [];
  filteredExercises: Exercise[] = [];
  myExercisesForTemplateFilter: Exercise[] = [];
  private customExercises = new Set<Exercise>();
  /** Ids of the coach's own exercises: still theirs when the list is read again (new objects). */
  private customIds = new Set<string>();
  /** YoCoach's exercises as the server gives them (the list shows those not already among the coach's). */
  private templateExercises: Exercise[] = [];
  /** Changes made here (create, edit, delete): a list asked before one of them is out of date. */
  private localChanges = 0;
  isLoading = false;
  enums: EnumResponse | null = null;

  editingExercise: Exercise | null = null;
  isTemplate = false;

  /** Type, muscles et matériel : la rangée « Corps / Muscles / Matériel » (2026-12-19). */
  bodyFilter: BodyFilter = { ...EMPTY_BODY_FILTER };
  /** La liste après la recherche et « Mes exercices », avant ce filtre : les nombres de la rangée. */
  filterBase: Exercise[] = [];
  /** « Tous / Mes exercices »: every exercise, or only the ones the coach created. */
  ownerFilter: ExerciseOwnerFilter = 'ALL';
  /** The delete being sent, and why it was refused (shown in its window). */
  deleting = false;
  deleteError = '';

  currentUserId = '';
  isRoleAdmin = false;
  canCreateTemplate = false;

  constructor(
    private exerciseService: ExerciseService,
    private documentService: DocumentService,
    private authService: AuthService,
    private location: Location,
    private hostElement: ElementRef<HTMLElement>,
    private confirmDialog: ConfirmDialogService,
    private toast: ToastService,
    private translate: TranslateService,
    /** The library a team shares (2026-12-24): « Créé par Sami », « Les miens », what an assistant may not change. */
    readonly teamLibrary?: TeamLibraryService,
  ) {}

  /** « Les miens » of a team: only the exercises the signed-in person made. */
  madeByMe = false;

  setMadeByMe(mine: boolean) {
    this.madeByMe = mine;
    this.applyFilters();
  }

  ngOnInit() {
    this.layoutBackButtonTimer = setTimeout(() => this.hideLayoutBackButton());
    console.log('Exercise Library - Checking authentication status');

    if (!this.authService.isLoggedIn()) {
      console.log('Exercise Library - Not logged in, redirecting to login');
      this.authService.login();
      return;
    }

    console.log('Exercise Library - User is logged in, loading data');
    this.loadCurrentUserAccess();
    this.loadEnums();
    this.loadAllExercises();
  }

  loadCurrentUserAccess() {
    const auth: any = this.authService as any;
    // The Keycloak token first (synchronous): AuthService.getToken() is async, so the getters below found nothing
    // and an admin was taken for a coach (no « template for all coaches » box).
    const token =
      this.keycloakToken(auth) ||
      this.callAuthGetter(auth, ['getValidAccessToken', 'getToken', 'getAccessToken', 'token']) ||
      this.readTokenFromStorage();

    const payload = this.decodeJwtPayload(token);
    const roles = this.extractRoles(payload);
    const normalizedRoles = roles.map((role) => role.toUpperCase());

    this.currentUserId =
      this.extractCurrentUserId(payload) ||
      this.callAuthGetter(auth, ['getCurrentUserId', 'getUserId', 'userId']) ||
      '';

    this.isRoleAdmin =
      normalizedRoles.includes('ROLE_ADMIN') ||
      normalizedRoles.includes('ADMIN') ||
      normalizedRoles.includes('ROLE_SUPER_ADMIN') ||
      normalizedRoles.includes('SUPER_ADMIN');

    this.canCreateTemplate = this.isRoleAdmin;

    console.log(
      '[ExerciseLibrary]',
      'currentUserId=',
      this.currentUserId,
      'roles=',
      normalizedRoles,
      'isAdmin=',
      this.isRoleAdmin,
      'canCreateTemplate=',
      this.canCreateTemplate,
    );
  }

  private callAuthGetter(auth: any, names: string[]): string {
    for (const name of names) {
      try {
        const value = typeof auth[name] === 'function' ? auth[name]() : auth[name];

        if (typeof value === 'string' && value.trim()) {
          return value.trim();
        }

        if (value && typeof value === 'object') {
          const possibleToken =
            value.access_token ||
            value.accessToken ||
            value.token ||
            value.id_token ||
            value.idToken;

          if (typeof possibleToken === 'string' && possibleToken.trim()) {
            return possibleToken.trim();
          }

          const possibleId = value.id || value.sub || value.userId;
          if (typeof possibleId === 'string' && possibleId.trim()) {
            return possibleId.trim();
          }
        }
      } catch {}
    }

    return '';
  }

  private keycloakToken(auth: any): string {
    try {
      const token = auth?.keycloak?.getKeycloakInstance?.()?.token;
      return typeof token === 'string' ? token : '';
    } catch {
      return '';
    }
  }

  private readTokenFromStorage(): string {
    const keys = [
      'authToken', // where AuthService stores it
      'access_token',
      'accessToken',
      'token',
      'id_token',
      'idToken',
      'kc_token',
      'auth_token',
    ];

    for (const storage of [localStorage, sessionStorage]) {
      for (const key of keys) {
        const value = storage.getItem(key);

        if (value && value.trim()) {
          return value.trim();
        }
      }
    }

    return '';
  }

  private decodeJwtPayload(token: string): any {
    if (!token || !token.includes('.')) return null;

    try {
      const payload = token.split('.')[1];
      const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(
        normalized.length + ((4 - (normalized.length % 4)) % 4),
        '=',
      );
      return JSON.parse(atob(padded));
    } catch {
      return null;
    }
  }

  private extractRoles(payload: any): string[] {
    const roles = new Set<string>();

    const addRole = (value: any) => {
      if (!value) return;

      if (Array.isArray(value)) {
        value.forEach(addRole);
        return;
      }

      if (typeof value === 'object') {
        ['authority', 'name', 'role', 'value'].forEach((key) => addRole(value[key]));
        return;
      }

      String(value)
        .replace('[', '')
        .replace(']', '')
        .replace(/,/g, ' ')
        .split(/\s+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .forEach((item) => roles.add(item));
    };

    if (payload) {
      addRole(payload.authorities);
      addRole(payload.roles);
      addRole(payload.scope);
      addRole(payload.scp);
      addRole(payload.auth);
      addRole(payload.realm_access?.roles);

      const resourceAccess = payload.resource_access;
      if (resourceAccess && typeof resourceAccess === 'object') {
        Object.values(resourceAccess).forEach((value: any) => addRole(value?.roles));
      }
    }

    return Array.from(roles);
  }

  private extractCurrentUserId(payload: any): string {
    if (!payload) return '';

    return String(
      payload.sub ||
      payload.userId ||
      payload.user_id ||
      payload.id ||
      payload.uid ||
      '',
    ).trim();
  }

  selectExercise(exerciseId: string) {
    this.selectedExercise = exerciseId;
  }

  deselectExercise() {
    this.selectedExercise = null;
  }

  openExerciseSelectModal(): void {
    this.showExerciseSelectModal = true;
  }

  closeExerciseSelectModal(): void {
    this.showExerciseSelectModal = false;
  }

  getExerciseName(): string {
    const exercise = this.allExercises.find(
      (item) => item.id === this.selectedExercise,
    );

    return exercise ? exercise.name : '';
  }

  getSelectedExercise(): Exercise | null {
    return (
      this.allExercises.find((item) => item.id === this.selectedExercise) ||
      null
    );
  }

  getExerciseVideoLink(exercise: Exercise | null): string {
    if (!exercise) return '';

    return (
      ((exercise as any).videoLink as string) ||
      ((exercise as any).videoUrl as string) ||
      ''
    ).trim();
  }

  getExerciseImageUrl(exercise: Exercise | null): string {
    if (!exercise) return '';

    return (
      ((exercise as any).imageUrl as string) ||
      ((exercise as any).image as string) ||
      ((exercise as any).thumbnailUrl as string) ||
      ((exercise as any).photoUrl as string) ||
      ''
    ).trim();
  }

  /** Uploaded files are saved as signed links that expire after 2 hours: show a renewed link instead. */
  private freshUrls = new Map<string, string>();
  freshMediaUrl(stored: string): string {
    if (!stored || !/[?&]X-Amz-Signature=/i.test(stored)) return stored;
    const known = this.freshUrls.get(stored);
    if (known !== undefined) return known;
    this.freshUrls.set(stored, stored);
    this.documentService.refreshStoredFileUrl(stored).subscribe({
      next: url => { if (/^https?:\/\//.test(url)) this.freshUrls.set(stored, url); },
      error: () => {},
    });
    return stored;
  }

  /** The uploaded MP4 of an exercise (not a YouTube link), with a renewed link. */
  getUploadedVideoUrl(exercise: Exercise | null): string {
    const link = this.getExerciseVideoLink(exercise);
    if (!link || this.getYouTubeVideoId(link) || !/^https?:\/\//i.test(link)) return '';
    return this.freshMediaUrl(link);
  }

  getExerciseThumbnail(exercise: Exercise | null): string {
    if (!exercise) return '';

    const existingImage = this.getExerciseImageUrl(exercise);

    if (existingImage) {
      return this.freshMediaUrl(existingImage);
    }

    const videoUrl = this.getExerciseVideoLink(exercise);
    const videoId = this.getYouTubeVideoId(videoUrl);

    if (!videoId) return '';

    return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  }

  getModalPreviewImage(): string {
    if (this.imagePreview || this.uploadedImageUrl) return this.imagePreview || this.uploadedImageUrl;
    const existingImage = this.keptSavedImage;
    if (existingImage) return this.freshMediaUrl(existingImage);
    if (this.savedImageRemoved) return '';
    const videoId = this.getYouTubeVideoId(this.videoLink);

    if (!videoId) return '';

    return `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  }

  getYouTubeVideoId(url: string): string {
    return youtubeVideoId(url);
  }

  openCreateModal() {
    if (this.isSaving) return;
    this.resetForm();
    this.showCreateModal = true;
    this.rememberModal();
  }

  /** What the exercise window held when it opened, to tell whether the coach changed something since. */
  private modalOpened = '';
  private askingToClose = false;

  private modalContent(): string {
    return JSON.stringify([
      this.exerciseName.trim(), this.exerciseType, this.equipmentChoice.join(','), this.muscle, this.secondaryMuscles.join(','), this.videoLink.trim(),
      this.exerciseDescription.trim(), this.isTemplate, this.imageFile?.name ?? '', this.videoFile?.name ?? '',
      this.uploadedImageUrl, this.uploadedVideoUrl,
    ]);
  }

  private rememberModal(): void {
    this.modalOpened = this.modalContent();
  }

  get exerciseFormChanged(): boolean {
    return this.showCreateModal && this.modalContent() !== this.modalOpened;
  }

  /** A click outside the window, ✕ or « Annuler »: asks first when what the coach typed would be lost. */
  async requestCloseCreateModal(): Promise<void> {
    if (this.isSaving || this.askingToClose) return;
    if (this.exerciseFormChanged) {
      this.askingToClose = true;
      const close = await this.confirmDialog.ask(CLOSE_UNSAVED);
      this.askingToClose = false;
      if (!close) return;
    }
    this.closeCreateModal();
  }

  /** Leaving the page (menu, browser back) with the exercise window changed asks first (unsavedChangesGuard). */
  hasUnsavedChanges(): boolean {
    return this.exerciseFormChanged && !this.isSaving;
  }

  @HostListener('window:beforeunload', ['$event'])
  warnBeforeClosingTab(event: BeforeUnloadEvent): void {
    warnBeforeUnload(event, this);
  }

  closeCreateModal() {
    if (this.isSaving) return;
    this.showCreateModal = false;
    this.resetForm();
  }

  loadEnums() {
    this.exerciseService.getEnums().subscribe({
      next: (enums) => {
        this.enums = enums;


      },
      error: (error) => console.error('Error loading enums:', error),
    });
  }

  /**
   * The coach's exercises and YoCoach's, every page, both at the same time. Opened again during the visit, the
   * library shows the lists it kept at once, then reads them again without the loader.
   */
  loadAllExercises() {
    const key = this.libraryKey();
    const kept = this.exerciseService.libraryCache;
    const fromCache = !!kept && kept.key === key;
    if (fromCache) this.setLists(kept!.mine, kept!.templates, false);
    else this.isLoading = true;

    const changesAtStart = this.localChanges;
    forkJoin({
      mine: this.exerciseService.getAllMyExercises(fromCache).pipe(
        catchError((error) => { console.error('Error loading my exercises:', error); return of(null); }),
      ),
      templates: this.exerciseService.getAllTemplateExercises(fromCache).pipe(
        catchError((error) => { console.error('Error loading template exercises:', error); return of(null); }),
      ),
    }).subscribe(({ mine, templates }) => {
      // A change made meanwhile is already in the lists: this answer was asked before it.
      if (this.localChanges !== changesAtStart) {
        this.isLoading = false;
        return;
      }
      if (mine === null && templates === null) {
        if (!fromCache) this.handleLoadError('both lists failed');
        return;
      }
      // Half an answer does not replace complete lists.
      if (fromCache && (mine === null || templates === null)) return;
      this.setLists(mine ?? [], templates ?? [], mine !== null && templates !== null);
    });
  }

  /** The coach and the team space they work in: the kept lists belong to them only. */
  private libraryKey(): string {
    return `${this.currentUserId}|${TeamSpaceService.storedOwnerId() ?? ''}`;
  }

  /** Shows the two lists (YoCoach's without those already among the coach's, then the coach's); `keep`: for the visit. */
  private setLists(mine: Exercise[], templates: Exercise[], keep: boolean) {
    this.myExercisesForTemplateFilter = mine;
    this.customExercises = new Set(mine);
    this.customIds = new Set(mine.map((exercise) => exercise.id).filter((id): id is string => !!id));
    this.templateExercises = templates;
    if (keep) this.exerciseService.libraryCache = { key: this.libraryKey(), mine, templates };
    const visibleTemplates = templates.filter((template) => !this.templateAlreadyInMyExercises(template));
    this.applyExercises([...visibleTemplates, ...mine]);
  }

  /** Complete lists are kept for this coach: a change made here goes into them too. */
  private get listsKept(): boolean {
    return this.exerciseService.libraryCache?.key === this.libraryKey();
  }

  /** The exercise just saved takes its place in the list (or joins it): the library is not read again. */
  private keepSaved(saved: Exercise | null | undefined) {
    if (!saved?.id) {
      this.loadAllExercises();
      return;
    }
    this.localChanges++;
    const mine = [...this.myExercisesForTemplateFilter];
    const index = mine.findIndex((exercise) => exercise.id === saved.id);
    if (index >= 0) mine[index] = saved;
    else mine.push(saved);
    this.setLists(mine, this.templateExercises, this.listsKept);
  }

  /** The exercise just deleted leaves the list: the library is not read again. */
  private dropDeleted(id: string) {
    this.localChanges++;
    this.setLists(
      this.myExercisesForTemplateFilter.filter((exercise) => exercise.id !== id),
      this.templateExercises.filter((exercise) => exercise.id !== id),
      this.listsKept,
    );
  }

  /** Same exercise from one reading of the list to the next: its line is kept, not drawn again. */
  trackExercise(index: number, exercise: Exercise): string | number {
    return exercise.id ?? index;
  }

  private applyExercises(exercises: Exercise[]) {
    this.allExercises = exercises;
    this.filteredExercises = exercises;
    this.isLoading = false;
    this.applyFilters();
  }

  ngOnDestroy() {
    if (this.layoutBackButtonTimer) {
      clearTimeout(this.layoutBackButtonTimer);
    }
    if (this.layoutBackButton) {
      this.layoutBackButton.style.display = this.layoutBackButtonDisplay;
    }
    this.videoResizeObserver?.disconnect();
    this.clearAttachment('image');
  }

  goBack(): void {
    this.location.back();
  }

  private hideLayoutBackButton(): void {
    const host = this.hostElement.nativeElement;
    const button = Array.from(document.querySelectorAll<HTMLElement>('button')).find(
      (candidate) =>
        !host.contains(candidate) && candidate.textContent?.trim().toLowerCase() === 'back',
    );

    if (!button) return;

    this.layoutBackButton = button;
    this.layoutBackButtonDisplay = button.style.display;
    button.style.setProperty('display', 'none', 'important');
  }

  private updateVideoPlayerSize(wrapper: HTMLElement) {
    const rect = wrapper.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height || (width * 9) / 16));

    if (this.videoPlayerWidth === width && this.videoPlayerHeight === height) {
      return;
    }

    this.videoPlayerWidth = width;
    this.videoPlayerHeight = height;
  }

  private handleLoadError(error: any) {
    console.error('Error loading exercises:', error);
    this.isLoading = false;
  }

  async createExercise() {
    this.touched = new Set(['name', 'type', 'equipment', 'muscle', 'youtube', 'description', 'image', 'video']);
    if (!this.canSave) return;
    if (this.editingExercise && !this.canManageExercise(this.editingExercise)) return;
    this.isSaving = true;
    this.saveError = '';
    let stage = 'save';
    try {
      // The picture of the chosen video, if it is still being taken (a few seconds at most).
      if (this.posterPending) await this.posterPending;
      // Check every page, including exercises not currently displayed.
      const names: string[] = [];
      let page = 0;
      let totalPages = 1;
      do {
        const response = await firstValueFrom(this.exerciseService.getMyExercises(page, 100));
        names.push(...response.content.filter(e => e.id !== this.editingExercise?.id).map(e => e.name));
        totalPages = response.totalPages;
        page++;
      } while (page < totalPages);
      if (names.some(name => sameExerciseName(name, this.exerciseName))) {
        this.attachmentErrors['name'] = 'EX_VALID_DUPLICATE';
        return;
      }
      const folder = `custom-exercises/${this.currentUserId || 'coach'}/${Date.now()}-${Math.random().toString(36).slice(2)}`;
      if (this.imageFile && !this.uploadedImageUrl) {
        stage = 'image';
        this.uploadedImageUrl = await firstValueFrom(this.documentService.uploadFileInPath(this.imageFile, folder));
        if (!/^https?:\/\//.test(this.uploadedImageUrl)) this.uploadedImageUrl = await firstValueFrom(this.documentService.simpleGenerateFileUrl(this.uploadedImageUrl));
      }
      if (this.videoFile && !this.uploadedVideoUrl) {
        stage = 'video';
        this.uploadedVideoUrl = await firstValueFrom(this.documentService.uploadFileInPath(this.videoFile, folder));
        if (!/^https?:\/\//.test(this.uploadedVideoUrl)) this.uploadedVideoUrl = await firstValueFrom(this.documentService.simpleGenerateFileUrl(this.uploadedVideoUrl));
      }
      stage = 'save';
      const videoId = this.getYouTubeVideoId(this.videoLink);
      // 2026-12-23: a new video takes the place of the old video's picture; an image removed stays removed.
      const imageUrl = this.uploadedImageUrl || this.keptSavedImage
        || (videoId && !this.savedImageRemoved ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : '');
      const exercise: any = {
        name: this.exerciseName.trim(), type: this.exerciseType, equipment: this.equipment, muscle: this.muscle,
        secondaryMuscles: this.secondaryMuscles.filter(m => m !== this.muscle),
        secondaryEquipment: this.equipmentChoice.slice(1),
        isTemplate: this.canCreateTemplate ? this.isTemplate : false,
        videoLink: this.uploadedVideoUrl || this.videoLink.trim(), description: this.exerciseDescription,
        createdBy: this.editingExercise?.createdBy || null, imageUrl, thumbnailUrl: imageUrl,
      };
      const updated = !!this.editingExercise;
      const saved = await firstValueFrom(this.editingExercise
        ? this.exerciseService.updateExercise(this.editingExercise.id!, exercise)
        : this.exerciseService.createExercise(exercise));
      this.isSaving = false;
      this.closeCreateModal();
      this.keepSaved(saved);
      this.toast.success(this.translate.instant(updated ? 'EXERCISE_UPDATED' : 'EXERCISE_CREATED'));
    } catch (error: any) {
      if (stage !== 'save') {
        if (stage === 'image') this.uploadedImageUrl = '';
        else this.uploadedVideoUrl = '';
        this.attachmentErrors[stage] = 'EX_VALID_UPLOAD_FAILED';
      }
      else if (error?.status === 409) {
        // 2026-12-23: 409 EXERCISE_EXISTS: already in YoCoach's base, or among the coach's exercises.
        this.attachmentErrors['name'] = exerciseExistsError(error)?.yocoach ? 'EXERCISE_EXISTS.IN_YOCOACH' : 'EX_VALID_DUPLICATE';
      }
      else this.saveError = 'EX_VALID_SAVE_FAILED';
    } finally {
      this.isSaving = false;
    }
  }

  resetForm() {
    this.clearAttachment('image');
    this.clearAttachment('video');
    this.touched.clear();
    this.attachmentErrors = {};
    this.saveError = '';
    this.exerciseName = '';
    this.exerciseType = '';
    this.equipmentChoice = [];
    this.muscle = '';
    this.secondaryMuscles = [];
    this.videoLink = '';
    this.exerciseDescription = '';
    this.isTemplate = false;
    this.editingExercise = null;
    this.savedImageRemoved = false;
  }

  /** 2026-12-23: « Retirer » on the image shown (the saved one too): the exercise is saved without image. */
  savedImageRemoved = false;

  /** A picture taken from a video: YouTube's, or the « …-from-video.jpg » taken from a video file. */
  private isAutoImage(url: string): boolean {
    return isVideoPoster(url) || /^https?:\/\/(?:img\.youtube\.com|i\d?\.ytimg\.com)\/vi(?:_webp)?\//i.test(url);
  }

  /** The video of the form is another one than the saved exercise's (a new link, a new file, or none). */
  private videoChanged(): boolean {
    if (!this.editingExercise) return false;
    if (this.videoFile) return true;
    const before = this.getExerciseVideoLink(this.editingExercise);
    const now = (this.uploadedVideoUrl || this.videoLink || '').trim();
    const idBefore = this.getYouTubeVideoId(before), idNow = this.getYouTubeVideoId(now);
    if (idBefore || idNow) return idBefore !== idNow;
    return before.split('?')[0] !== now.split('?')[0];
  }

  /**
   * The saved image the exercise keeps: none when the coach removed it, nor when it was the picture of the old video
   * and the video changed (the new video's picture takes its place, 2026-12-23). A picture of the coach's own stays.
   */
  get keptSavedImage(): string {
    const saved = this.getExerciseImageUrl(this.editingExercise);
    if (!saved || this.savedImageRemoved) return '';
    return this.videoChanged() && this.isAutoImage(saved) ? '' : saved;
  }

  /** « Retirer » under the image: the chosen file, the saved image, or the video's picture. */
  removeImage(): void {
    this.clearAttachment('image');
    this.savedImageRemoved = true;
    this.touch('image');
  }

  /** An image is shown in the form: « Retirer » can take it away. */
  get hasRemovableImage(): boolean {
    return !!this.getModalPreviewImage();
  }

  /** Adds or removes a secondary muscle (the main muscle is never one). */
  toggleSecondaryMuscle(mg: string): void {
    if (mg === this.muscle) return;
    this.secondaryMuscles = this.secondaryMuscles.includes(mg)
      ? this.secondaryMuscles.filter(m => m !== mg)
      : [...this.secondaryMuscles, mg];
  }

  /** Adds or removes a piece of equipment (the first one chosen stays the main one). */
  toggleEquipment(eq: string): void {
    this.equipmentChoice = this.equipmentChoice.includes(eq)
      ? this.equipmentChoice.filter(e => e !== eq)
      : [...this.equipmentChoice, eq];
    this.touch('equipment');
  }

  /** « Haltères, Bande » for the list and the card. */
  equipmentLabel(exercise: Exercise | null | undefined): string {
    return exerciseEquipment(exercise).map(e => this.translate.instant(this.getEquipmentTranslationKey(e))).join(', ');
  }

  editExercise(exercise: Exercise) {
    if (this.isSaving) return;
    if (!this.canManageExercise(exercise)) {
      console.warn('Edit blocked: current user is not the owner of this exercise');
      return;
    }

    this.resetForm();
    this.editingExercise = exercise;
    this.exerciseName = exercise.name;
    this.exerciseType = exercise.type;
    this.equipmentChoice = exerciseEquipment(exercise);
    this.muscle = exercise.muscle;
    this.secondaryMuscles = [...(exercise.secondaryMuscles ?? [])];
    this.isTemplate = this.canCreateTemplate ? exercise.isTemplate || false : false;
    const existingVideo = this.getExerciseVideoLink(exercise);
    this.videoLink = this.getYouTubeVideoId(existingVideo) ? existingVideo : '';
    this.uploadedVideoUrl = this.videoLink ? '' : existingVideo;
    this.exerciseDescription = exercise.description || '';
    this.showCreateModal = true;
    this.rememberModal();
  }

  deleteExercise(exercise: Exercise) {
    if (!this.canDeleteExercise(exercise)) {
      console.warn('Delete blocked: current user is not the owner of this exercise');
      return;
    }

    this.exerciseToDelete = exercise;
    this.deleteError = '';
    this.showDeleteModal = true;
    // « Annuler » has the focus, as in the site's other questions: Enter never deletes by mistake.
    setTimeout(() => this.deleteCancelButton?.nativeElement.focus());
  }

  @ViewChild('deleteCancelButton') private deleteCancelButton?: ElementRef<HTMLButtonElement>;

  /** Escape closes the delete window (not while the delete is being sent). */
  @HostListener('document:keydown.escape')
  closeDeleteOnEscape(): void {
    if (this.showDeleteModal) this.closeDeleteModal();
  }

  confirmDelete() {
    if (this.exerciseToDelete && !this.deleting) {
      if (!this.canDeleteExercise(this.exerciseToDelete)) {
        console.warn('Delete blocked: current user is not the owner of this exercise');
        this.closeDeleteModal();
        return;
      }

      this.deleting = true;
      this.deleteError = '';
      const deletedId = this.exerciseToDelete.id!;
      this.exerciseService.deleteExercise(deletedId).subscribe({
        next: () => {
          this.deleting = false;
          this.dropDeleted(deletedId);
          this.closeDeleteModal();
          this.toast.success(this.translate.instant('EXERCISE_DELETED'));
        },
        error: (error) => {
          // The window stays open with the reason: the coach can try again or cancel.
          this.deleting = false;
          console.error('Error deleting exercise:', error);
          this.deleteError = 'EXERCISE_DELETE_FAILED';
        },
      });
    }
  }

  closeDeleteModal() {
    if (this.deleting) return;
    this.showDeleteModal = false;
    this.exerciseToDelete = null;
    this.deleteError = '';
  }

  getEquipmentTranslationKey(value: string | null | undefined): string {
    return value ? `EXERCISE_EQUIPMENT_${value}` : '';
  }

  getMuscleTranslationKey(value: string | null | undefined): string {
    return value ? `EXERCISE_MUSCLE_${value}` : '';
  }

  getTypeTranslationKey(value: string | null | undefined): string {
    return value ? `EXERCISE_TYPE_${value}` : '';
  }

  applyFilters() {
    this.filterBase = filterExercises(this.allExercises, {
      search: this.searchTerm,
      equipment: '',
      muscle: '',
      type: '',
      owner: this.ownerFilter,
    }, (exercise) => this.isCustomExercise(exercise))
      .filter((exercise) => !this.madeByMe || (this.isCustomExercise(exercise) && !!this.teamLibrary?.isMine(exercise)));
    this.filteredExercises = this.filterBase.filter((exercise) => matchesBodyFilter(exercise as BodyMapExercise, this.bodyFilter));

    this.clearSelectionIfFilteredOut();
  }

  setBodyFilter(filter: BodyFilter) {
    this.bodyFilter = filter;
    this.applyFilters();
  }

  setOwnerFilter(owner: ExerciseOwnerFilter) {
    this.ownerFilter = owner;
    this.applyFilters();
  }

  /** The line under « Type d'exercice »: what the chosen type is for (« Musculation » and « Force » told apart). */
  get typeHintKey(): string {
    return exerciseTypeHintKey(this.exerciseType);
  }

  onSearch() {
    this.applyFilters();
  }

  onFilterChange() {
    this.applyFilters();
  }

  canShowExerciseActions(exercise: Exercise): boolean {
    return this.canManageExercise(exercise);
  }

  canManageExercise(exercise: Exercise | null): boolean {
    if (!exercise) return false;
    return this.isCustomExercise(exercise) && !this.teamLibrary?.locked(exercise);
  }

  /** In a team, only the head coach and the person who created it delete it. */
  canDeleteExercise(exercise: Exercise | null): boolean {
    return this.canManageExercise(exercise) && (this.teamLibrary?.removable(exercise) ?? true);
  }

  isCustomExercise(exercise: Exercise): boolean {
    // By id too: an exercise opened before the list was read again is still the coach's.
    return this.customExercises.has(exercise) || (!!exercise?.id && this.customIds.has(exercise.id));
  }

  private clearSelectionIfFilteredOut() {
    if (!this.selectedExercise) return;

    const selectedStillVisible = this.filteredExercises.some(
      (exercise) => exercise.id === this.selectedExercise,
    );

    if (!selectedStillVisible) {
      this.selectedExercise = null;
    }
  }

  getInstructionLines(exercise: Exercise | null): string[] {
    if (!exercise) return [];

    const data = exercise as any;
    const rawInstructions =
      data.instructions ||
      data.instruction ||
      data.instructionSteps ||
      data.steps ||
      exercise.description ||
      '';

    return this.normalizeDetailLines(rawInstructions);
  }

  getTipLines(exercise: Exercise | null): string[] {
    if (!exercise) return [];

    const data = exercise as any;
    const rawTips =
      data.tips ||
      data.tip ||
      data.coachingTips ||
      data.safetyTips ||
      data.notes ||
      '';

    return this.normalizeDetailLines(rawTips);
  }

  private normalizeDetailLines(value: any): string[] {
    if (!value) return [];

    if (Array.isArray(value)) {
      return value
        .map((item) => String(item || '').trim())
        .filter(Boolean);
    }

    return String(value)
      .split(/\r?\n|(?:^|\s)(?:\d+[\).]|[-•])\s+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  private templateAlreadyInMyExercises(template: Exercise): boolean {
    const templateKeys = this.getExerciseDuplicateKeys(template);

    return this.myExercisesForTemplateFilter.some((exercise) => {
      const exerciseKeys = this.getExerciseDuplicateKeys(exercise);
      return exerciseKeys.some((key) => templateKeys.includes(key));
    });
  }

  private getExerciseDuplicateKeys(exercise: Exercise): string[] {
    const keys = new Set<string>();

    const id = String((exercise as any).id || '').trim();
    const refId = String((exercise as any).exerciseRef?.id || '').trim();

    if (id) keys.add(`id:${id}`);
    if (refId) keys.add(`id:${refId}`);

    const name = String(
      (exercise as any).name || (exercise as any).exerciseRef?.name || '',
    )
      .trim()
      .toLowerCase();

    const type = String(
      (exercise as any).type || (exercise as any).exerciseRef?.type || '',
    )
      .trim()
      .toLowerCase();

    const muscle = String(
      (exercise as any).muscle || (exercise as any).exerciseRef?.muscle || '',
    )
      .trim()
      .toLowerCase();

    const equipment = String(
      (exercise as any).equipment || (exercise as any).exerciseRef?.equipment || '',
    )
      .trim()
      .toLowerCase();

    if (name) keys.add(`name:${name}`);
    if (name && type) keys.add(`name_type:${name}|${type}`);
    if (name && muscle && equipment) {
      keys.add(`details:${name}|${type}|${muscle}|${equipment}`);
    }

    return Array.from(keys);
  }
}
