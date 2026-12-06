import { Component, inject, signal } from '@angular/core';
import { ViewportScroller } from '@angular/common';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  protected readonly title = signal('Hai la Munte');

  constructor() {
    // Saltul la o ancoră lasă loc pentru bara de sus
    inject(ViewportScroller).setOffset([0, 88]);
  }
}
