import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { ConfirmDialogComponent } from './confirm-dialog.component';
import { ConfirmDialogService } from './confirm-dialog.service';

describe('Confirmation window', () => {
  let fixture: ComponentFixture<ConfirmDialogComponent>;
  let dialog: ConfirmDialogService;
  const question = { title: 'CONFIRM_ACTION.DELETE_TASK_TITLE', text: 'CONFIRM_ACTION.DELETE_TASK_TEXT', params: { name: 'Marcher' }, confirm: 'DELETE' };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConfirmDialogComponent, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
    }).compileComponents();
    fixture = TestBed.createComponent(ConfirmDialogComponent);
    dialog = TestBed.inject(ConfirmDialogService);
    fixture.detectChanges();
  });

  const buttons = () => fixture.nativeElement.querySelectorAll('.cd-btn') as NodeListOf<HTMLButtonElement>;

  it('shows nothing until a question is asked', () => {
    expect(fixture.nativeElement.querySelector('.cd')).toBeNull();
  });

  it('answers true on the red button only', async () => {
    const answer = dialog.ask(question);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cd')).not.toBeNull();
    buttons()[1].click();
    expect(await answer).toBeTrue();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cd')).toBeNull();
  });

  it('answers false on « Annuler », the backdrop and Escape', async () => {
    let answer = dialog.ask(question);
    fixture.detectChanges();
    buttons()[0].click();
    expect(await answer).toBeFalse();

    answer = dialog.ask(question);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.cd-backdrop') as HTMLElement).click();
    expect(await answer).toBeFalse();

    answer = dialog.ask(question);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await answer).toBeFalse();
  });

  describe('a name to type (« Renommer »)', () => {
    const rename = { title: 'PROGRAM_FILES.RENAME_PROMPT', value: 'Programme été', confirm: 'PROGRAM_FILES.RENAME' };
    const field = () => fixture.nativeElement.querySelector('.cd-input') as HTMLInputElement;
    const type = (text: string) => {
      field().value = text;
      field().dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    it('shows the current name and gives the new one, trimmed', async () => {
      const answer = dialog.askText(rename);
      fixture.detectChanges();
      expect(field().value).toBe('Programme été');
      type('  Programme hiver ');
      buttons()[1].click();
      expect(await answer).toBe('Programme hiver');
    });

    it('waits for a name, and Enter gives it', async () => {
      const answer = dialog.askText(rename);
      fixture.detectChanges();
      type('   ');
      expect(buttons()[1].disabled).toBeTrue();
      type('Programme hiver');
      expect(buttons()[1].disabled).toBeFalse();
      field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      expect(await answer).toBe('Programme hiver');
    });

    it('gives nothing on « Annuler »', async () => {
      const answer = dialog.askText(rename);
      fixture.detectChanges();
      type('Programme hiver');
      buttons()[0].click();
      expect(await answer).toBeNull();
    });
  });

  it('a yes/no question has no field', () => {
    void dialog.ask(question);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cd-input')).toBeNull();
    dialog.answer(false);
  });

  it('answers « no » to a question still open when another one comes', async () => {
    const first = dialog.ask(question);
    const second = dialog.ask(question);
    expect(await first).toBeFalse();
    dialog.answer(true);
    expect(await second).toBeTrue();
  });
});
