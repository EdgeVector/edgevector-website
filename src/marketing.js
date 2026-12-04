import { initAnalytics, capturePageview } from './analytics';
import { initSentry } from './sentry';
import './marketing/motion.js';
import './marketing/site.js';
import './marketing/scroll-metal.js';

initSentry();
initAnalytics();
capturePageview();
