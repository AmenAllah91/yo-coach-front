import { Component } from '@angular/core';
import { Location } from '@angular/common';
import { FeatherModule } from 'angular-feather';
import { TranslateModule } from '@ngx-translate/core';

@Component({
  selector: 'app-back-button',
  standalone: true,
  imports: [FeatherModule, TranslateModule],
  template: `
    <button class="back-btn" (click)="goBack()" type="button" [attr.aria-label]="'BACK' | translate">
      <i-feather name="arrow-left" class="back-icon"></i-feather>
      <span class="back-label">{{ 'BACK' | translate }}</span>
    </button>
  `,
  styles: [`
    :host {
      display: block;
      padding: 1rem 2rem 0;
    }
    .back-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding-block: 0.5rem 0.5rem; padding-inline: 0.625rem 1rem;
      border: 1px solid light-dark(#e5e7eb, #34393f);
      border-radius: 9999px;
      background: light-dark(rgba(255,255,255,0.85), rgba(29, 33, 37, 0.85));
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      color: light-dark(#374151, #d1d6df);
      font-size: 0.875rem;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.2s ease;
      box-shadow: 0 1px 2px rgba(0,0,0,0.04);
    }
    .back-btn:hover {
      background: light-dark(#fff, #1d2125);
      border-color: light-dark(#d1d5db, #3a3d42);
      box-shadow: 0 4px 12px rgba(0,0,0,0.08);
      color: light-dark(#111827, #e8ecf6);
      transform: translateX(calc(-2px * var(--yc-dir, 1)));
    }
    .back-btn:active {
      transform: translateX(calc(-1px * var(--yc-dir, 1))) scale(0.98);
      box-shadow: 0 1px 4px rgba(0,0,0,0.06);
    }
    .back-icon {
      width: 1.125rem;
      height: 1.125rem;
      transition: transform 0.2s ease;
    }
    .back-btn:hover .back-icon {
      transform: translateX(calc(-2px * var(--yc-dir, 1)));
    }
    .back-label {
      line-height: 1;
    }
  `]
})
export class BackButtonComponent {
  constructor(private location: Location) {}

  goBack(): void {
    this.location.back();
  }
}
