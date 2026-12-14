import type { Bootstrap } from '../config/bootstrap.ts';
import type { Context } from '../config/context.ts';

/** The entry point that the root creates. Nothing is defined yet, so it answers every request with 501. */
export class App implements Bootstrap {
  async handle(_context: Context): Promise<Response> {
    return new Response('Not implemented', { status: 501 });
  }
}
