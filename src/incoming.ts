import type { StateConsumer } from '../config/state-consumer.ts';

/** The messages on the channel of this app. Each is the body of one MCP request. */
export interface Incoming extends StateConsumer {}
