import { Routes } from '@angular/router';

// The micro-frontend owns exactly the URLs under the shell route that hosts
// it. There is deliberately no wildcard route: a URL owned by another unit
// does not match, which is what the shared-history benchmark exercises.
export const routes: Routes = [{ path: 'micro-frontend-4', children: [] }];
