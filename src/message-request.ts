import { PROTOCOL_VERSION_META_KEY } from '@modelcontextprotocol/server';

/**
 * Makes an MCP request over HTTP of a message. A channel only passes on the body of a request, but MCP also requires
 * headers. They repeat what is in the body, so this takes them from there.
 */
export class MessageRequest {
  /** Which parameter the `Mcp-Name` header repeats. */
  readonly #names = new Map([['tools/call', 'name'], ['prompts/get', 'name'], ['resources/read', 'uri']]);

  /** Takes the request that the root made for the message, and what was sent. */
  create(request: Request, state: string | Uint8Array): Request {
    const headers = new Headers({ accept: 'application/json, text/event-stream' });
    // Bytes get no type, because MCP is JSON, which arrives as text. The answer is then that the type is not supported.
    if (typeof state === 'string') {
      headers.set('content-type', 'application/json');
      this.#repeat(headers, this.#parse(state));
    }
    return new Request(request.url, { method: 'POST', headers, body: state as BodyInit, signal: request.signal });
  }

  #repeat(headers: Headers, body: any): void {
    const name = body?.params?.[this.#names.get(body?.method) ?? ''];
    this.#set(headers, 'mcp-protocol-version', body?.params?._meta?.[PROTOCOL_VERSION_META_KEY]);
    this.#set(headers, 'mcp-method', body?.method);
    // In the encoding that MCP has for names that do not fit in a header.
    if (typeof name === 'string') headers.set('mcp-name', `=?base64?${Buffer.from(name).toString('base64')}?=`);
  }

  /** Leaves out what cannot be in a header. The answer is then that the header is missing. */
  #set(headers: Headers, header: string, value: unknown): void {
    if (typeof value === 'string' && /^[\x21-\x7e]+$/.test(value)) headers.set(header, value);
  }

  /** Returns undefined for text that is not JSON. The MCP handler gets the same text, and answers that. */
  #parse(text: string): unknown {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  }
}
