import type { UserFiles } from '../config/user-files.ts';

/** The user's copy of the tree, which follows them to every place where they run the app. */
export interface TreeFiles extends UserFiles {}
