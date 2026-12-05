/**
 * Host half of dsh-provider-toggle.
 *
 * Pure UI plugin: the empty `apply` exists so the package appears as an active
 * Loader entry, which is what lets the client-module scan discover its
 * `dsh.client` declaration and ship the browser half. The switch state lives in
 * the renderer (localStorage), so there is nothing to own on the host.
 *
 * @module dsh-provider-toggle
 */

export const name = 'dsh-provider-toggle';
export const inject = [];

export function apply() {}
