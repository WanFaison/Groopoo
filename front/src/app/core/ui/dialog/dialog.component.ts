import { Component, ElementRef, HostListener, effect, input, output, viewChild } from '@angular/core';

export type DialogTone = 'neutral' | 'warning' | 'danger';

let nextId = 0;

/**
 * Fenêtre (spécifications §2.4) : 440–600 px, rayon 18 px, icône d'en-tête colorée selon le ton,
 * bouton ×, Échap et clic sur le fond = fermer. Le contenu va dans le corps, les boutons dans [dialog-actions]
 * (« Annuler » à gauche du bouton qui confirme).
 */
@Component({
  selector: 'app-dialog',
  templateUrl: './dialog.component.html',
  styleUrl: './dialog.component.css',
})
export class DialogComponent {
  readonly open = input(false);
  readonly title = input.required<string>();
  readonly icon = input('bi-info-circle');
  readonly tone = input<DialogTone>('neutral');
  readonly closed = output<void>();

  readonly titleId = `dialog-title-${++nextId}`;
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private returnFocus: HTMLElement | null = null;

  constructor() {
    effect(() => {
      if (this.open()) {
        this.returnFocus = document.activeElement as HTMLElement | null;
        queueMicrotask(() => {
          const el = this.panel()?.nativeElement;
          const first = el?.querySelector<HTMLElement>('input, select, textarea, [autofocus]') ?? el;
          first?.focus();
        });
      } else if (this.returnFocus) {
        this.returnFocus.focus?.();
        this.returnFocus = null;
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open()) this.closed.emit();
  }
}
