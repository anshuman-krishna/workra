import { z } from 'zod';

// zod would write its own faster parsers, and tries whether it may. the content security policy
// of the web app says no, and firefox puts that in the console of every page. this has to run
// before the first schema is made.
z.config({ jitless: true });
