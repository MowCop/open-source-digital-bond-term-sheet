import { describe, expect, it, vi } from 'vitest';
import { notifySignup, type Signup } from '../../../supabase/functions/notify-author-on-signup/notify';
function fixture() {
 const saved: Signup = {name:'Alex Bank',organization:'Northwind Bank',email:'alex@example.test',signedUpAt:'2026-12-31',deliveries:{}};
 let busy = false, complete = false;
 const deps = {
  claim: vi.fn(async (_id:string,_token:string) => { if(busy||complete)return null;busy=true;return structuredClone(saved); }),
  record: vi.fn(async (_id:string,_token:string,slot:string) => { saved.deliveries[slot]=true; }),
  finish: vi.fn(async () => {busy=false; complete=['author','fallback','ack'].every(k=>saved.deliveries[k]);}),
  send: vi.fn(async () => ({sent:true})),
 };
 return {deps,saved};
}
describe('Signup notification delivery', () => {
 it('claims once under concurrent requests and repeated visits', async () => {
  const {deps}=fixture();
  await Promise.all([notifySignup('caller','owner@example.test','desk@example.test',deps),notifySignup('caller','owner@example.test','desk@example.test',deps)]);
  await notifySignup('caller','owner@example.test','desk@example.test',deps);
  expect(deps.send).toHaveBeenCalledTimes(3);
  expect(deps.record).toHaveBeenCalledTimes(3);
  expect(deps.claim.mock.calls.every(c=>c[0]==='caller')).toBe(true);
 });
 it('retries only failed recipients, using the same idempotency key', async () => {
  const {deps}=fixture();deps.send.mockRejectedValueOnce(new Error('mail offline'));
  expect((await notifySignup('caller','owner@example.test','desk@example.test',deps)).retry).toBe(true);
  await notifySignup('caller','owner@example.test','desk@example.test',deps);
  expect(deps.send).toHaveBeenCalledTimes(4);
  expect(deps.send.mock.calls[0]).toEqual(deps.send.mock.calls[3]);
 });
 it('does not send the author two copies when the fallback is identical', async () => {
  const {deps}=fixture();await notifySignup('caller','desk@example.test','desk@example.test',deps);
  expect(deps.send).toHaveBeenCalledTimes(2);
 });
});
