import './temporal.js'; // must stay first: installs globalThis.Temporal where it is not native
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
