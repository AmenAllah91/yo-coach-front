import { CommonModule } from '@angular/common';
import { Component, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { pictureMissing } from './picture-missing';
import { CoachSettingsService } from 'app/service/coach-settings.service';
import { ConfirmDialogService } from '@shared/components/confirm-dialog/confirm-dialog.service';
import { CLOSE_UNSAVED, warnBeforeUnload } from 'app/config/guard/unsaved-changes.guard';

export type ProgressPose = 'FRONT' | 'SIDE' | 'BACK';
const ALL_POSES: ProgressPose[] = ['FRONT', 'SIDE', 'BACK'];
export interface AddProgressPicturePayload {
  /** One file per pose asked for: every pose, or only the ones requested by a coach task. */
  files: Partial<Record<ProgressPose, File>>;
  weight: number;
  date: string;
  note: string;
}
/** Opened from a coach "Client progress" task: only these poses, prefilled with the task date. */
export interface ProgressPictureRequest {
  poses: ProgressPose[];
  date: string;
}
@Component({selector:'app-add-progress-picture-modal',standalone:true,imports:[CommonModule,FormsModule,TranslateModule],templateUrl:'./add-progress-picture-modal.component.html',styleUrls:['./add-progress-picture-modal.component.scss']})
export class AddProgressPictureModalComponent implements OnChanges {
 @Input() isOpen=false; @Input() saving=false; @Input() error:string|null=null; @Input() request:ProgressPictureRequest|null=null;
 @Output() close=new EventEmitter<void>(); @Output() save=new EventEmitter<AddProgressPicturePayload>();
 poses:ProgressPose[]=[...ALL_POSES]; activePose:ProgressPose='FRONT';
 files:Partial<Record<ProgressPose,File>>={}; previews:Partial<Record<ProgressPose,string|ArrayBuffer|null>>={}; fileErrors:Partial<Record<ProgressPose,boolean>>={};
 weight:number|null=null; note=''; date=this.today();
 /** The date the window opened with, to tell whether the coach changed it. */
 private openedDate=this.date; private askingToClose=false;
 constructor(private coachSettingsService:CoachSettingsService,private confirmDialog:ConfirmDialogService,private translate:TranslateService){}
 get weightUnitLabel(){return this.coachSettingsService.getWeightUnit();}
 ngOnChanges(c:SimpleChanges){if(c['isOpen']?.currentValue)this.reset();}
 private today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
 private reset(){const requested=this.request?.poses??[];this.poses=ALL_POSES.filter(p=>!requested.length||requested.includes(p));this.files={};this.previews={};this.fileErrors={};this.activePose=this.poses[0];this.weight=null;this.note='';this.date=this.request?.date||this.today();this.openedDate=this.date;}
 onFileSelected(pose:ProgressPose,event:Event){this.select(pose,(event.target as HTMLInputElement).files?.[0]??null);}
 private select(pose:ProgressPose,file:File|null){if(this.saving||!file)return; const bad=!['image/jpeg','image/png'].includes(file.type)||file.size>10*1024*1024; this.fileErrors[pose]=bad; if(bad){delete this.files[pose];delete this.previews[pose];return;} this.files[pose]=file; const r=new FileReader();r.onload=()=>{if(this.files[pose]===file)this.previews[pose]=r.result};r.readAsDataURL(file);}
 remove(pose:ProgressPose){if(this.saving)return;delete this.files[pose];delete this.previews[pose];delete this.fileErrors[pose];}
 /** A coach request needs every pose it asks for; otherwise one photo is enough. Then the weight and the date. */
 missing():string[]{return pictureMissing({requiredPoses:this.request?.poses?.length?this.poses:[],posesWithPhoto:this.poses.filter(p=>!!this.files[p]),weight:this.weight,date:this.date});}
 isFormValid(){return this.missing().length===0;}
 /** « Il manque : la photo, le poids. » next to the grey button (2026-12-09: before, nothing said why). */
 missingText():string{const items=this.missing();if(!items.length)return '';const sep=(this.translate.currentLang||'').startsWith('ar')?'، ':', ';return this.translate.instant('PROGRESS_MISSING',{items:items.map(k=>this.translate.instant(k)).join(sep)});}
 submit(){if(this.saving||!this.isFormValid()||this.weight==null)return;this.save.emit({files:{...this.files},weight:this.weight,date:this.date,note:this.note.trim()});}
 /** Something chosen or typed since the window opened (a photo, the weight, the note, another date). */
 hasUnsavedChanges(){return this.isOpen&&!this.saving&&(Object.keys(this.files).length>0||this.weight!=null||!!this.note.trim()||this.date!==this.openedDate);}
 /** A click beside the window, × or « Annuler »: asks first when what the coach chose or typed would be lost. */
 async onClose(){if(this.saving||this.askingToClose)return;if(this.hasUnsavedChanges()){this.askingToClose=true;const close=await this.confirmDialog.ask(CLOSE_UNSAVED);this.askingToClose=false;if(!close)return;}this.close.emit();}
 @HostListener('window:beforeunload',['$event']) warnBeforeClosingTab(event:BeforeUnloadEvent){warnBeforeUnload(event,this);}
}