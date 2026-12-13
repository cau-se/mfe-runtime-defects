import { Component } from '@angular/core';

// Second shell-only route. Sequence S1 of the routing benchmark navigates
// between two shell routes before entering a micro-frontend route.
@Component({
  selector: 'app-about',
  template: `
    <section class="mx-auto max-w-2xl px-6 py-16">
      <p class="text-sm text-neutral-600">
        About this benchmark. A second route owned by the shell.
      </p>
    </section>
  `,
})
export class About {}
