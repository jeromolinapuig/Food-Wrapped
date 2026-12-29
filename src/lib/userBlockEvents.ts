export const USER_BLOCKS_CHANGED = 'bw-user-blocks-updated';
export type UserBlockAction = 'blocked' | 'unblocked';
export function notifyUserBlocksChanged(action: UserBlockAction) {
  window.dispatchEvent(new CustomEvent<UserBlockAction>(USER_BLOCKS_CHANGED, { detail: action }));
}
