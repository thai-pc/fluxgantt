import './temporal'; // must stay first: installs globalThis.Temporal where it is not native
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app';

bootstrapApplication(App).catch((error: unknown) => console.error(error));
