import { once } from 'node:events';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import assignmentsRoute from '../assignments';

const getAvailability = vi.hoisted(() => vi.fn());
vi.mock('../../services/routeService', () => ({
  default: { userRequestedAssignmentAvailability: getAvailability },
}));
vi.mock('../../services/databaseService', () => ({
  default: { getSessionApiKey: vi.fn() },
}));

let server: Server;
let availabilityUrl: string;

beforeAll(async () => {
  const app = express();
  app.use('/api', assignmentsRoute);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server is unavailable');
  availabilityUrl = `http://127.0.0.1:${address.port}/api/courses/42/assignments/availability`;
});

afterAll(async () => {
  if (server?.listening) {
    const closed = once(server, 'close');
    server.close();
    await closed;
  }
});

beforeEach(() => {
  getAvailability.mockReset();
  getAvailability.mockResolvedValue([]);
});

test.each([
  ['', false],
  ['?gradeImpact=true', true],
  ['?gradeImpact=false', false],
])('accepts query %j and passes %s to the service', async (query, includeGradeImpact) => {
  const response = await fetch(availabilityUrl + query, { headers: { 'X-API-Key': 'student-key' } });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ assignments: [] });
  expect(getAvailability).toHaveBeenCalledExactlyOnceWith('student-key', '42', includeGradeImpact);
});

test.each([
  '?gradeImpact=treu',
  '?gradeImpact=',
  '?gradeImpact=true&gradeImpact=true',
  '?gradeImpact=true&gradeImpact=false',
])('rejects invalid query %s before calling the service', async (query) => {
  const response = await fetch(availabilityUrl + query, { headers: { 'X-API-Key': 'student-key' } });
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: 'gradeImpact must be a single true or false value' });
  expect(getAvailability).not.toHaveBeenCalled();
});

test('returns 401 before query validation when credentials are missing', async () => {
  const response = await fetch(availabilityUrl + '?gradeImpact=treu');
  expect(response.status).toBe(401);
  expect(getAvailability).not.toHaveBeenCalled();
  await response.json();
});
