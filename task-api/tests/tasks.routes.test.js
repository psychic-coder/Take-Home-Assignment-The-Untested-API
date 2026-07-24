const request = require('supertest');
const app = require('../src/app');
const taskService = require('../src/services/taskService');

const DAY = 24 * 60 * 60 * 1000;
const past = () => new Date(Date.now() - DAY).toISOString();
const future = () => new Date(Date.now() + DAY).toISOString();

const seed = (overrides = {}) =>
  taskService.create({ title: 'seeded task', ...overrides });

beforeEach(() => {
  taskService._reset();
});

describe('GET /tasks', () => {
  it('returns an empty list when there are no tasks', async () => {
    const res = await request(app).get('/tasks');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns every task', async () => {
    seed({ title: 'a' });
    seed({ title: 'b' });

    const res = await request(app).get('/tasks');

    expect(res.status).toBe(200);
    expect(res.body.map((t) => t.title)).toEqual(['a', 'b']);
  });

  it('filters by status', async () => {
    seed({ title: 'a', status: 'todo' });
    seed({ title: 'b', status: 'done' });

    const res = await request(app).get('/tasks?status=done');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].title).toBe('b');
  });

  it('returns the first page of results', async () => {
    for (let i = 1; i <= 25; i++) seed({ title: `task ${i}` });

    const res = await request(app).get('/tasks?page=1&limit=10');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(10);
    expect(res.body[0].title).toBe('task 1');
  });

  it('returns the second page of results', async () => {
    for (let i = 1; i <= 25; i++) seed({ title: `task ${i}` });

    const res = await request(app).get('/tasks?page=2&limit=10');

    expect(res.body[0].title).toBe('task 11');
    expect(res.body).toHaveLength(10);
  });

  it('returns an empty page past the end of the list', async () => {
    seed();

    const res = await request(app).get('/tasks?page=5&limit=10');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('defaults to page 1 with a limit of 10 when the params are unparseable', async () => {
    for (let i = 1; i <= 12; i++) seed({ title: `task ${i}` });

    const res = await request(app).get('/tasks?page=abc&limit=xyz');

    expect(res.body).toHaveLength(10);
    expect(res.body[0].title).toBe('task 1');
  });

  it.failing('BUG #7: combines the status filter with pagination', async () => {
    for (let i = 1; i <= 15; i++) seed({ title: `task ${i}`, status: 'todo' });

    const res = await request(app).get('/tasks?status=todo&page=2&limit=10');

    expect(res.body).toHaveLength(5);
  });

  it.failing('BUG #9: rejects an unknown status value', async () => {
    const res = await request(app).get('/tasks?status=banana');
    expect(res.status).toBe(400);
  });

  it.failing('BUG #8: rejects a negative page', async () => {
    const res = await request(app).get('/tasks?page=-1&limit=10');
    expect(res.status).toBe(400);
  });
});

describe('GET /tasks/stats', () => {
  it('returns zeroes for an empty store', async () => {
    const res = await request(app).get('/tasks/stats');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ todo: 0, in_progress: 0, done: 0, overdue: 0 });
  });

  it('returns counts by status plus the overdue count', async () => {
    seed({ status: 'todo', dueDate: past() });
    seed({ status: 'todo', dueDate: future() });
    seed({ status: 'in_progress' });
    seed({ status: 'done', dueDate: past() });

    const res = await request(app).get('/tasks/stats');

    expect(res.body).toEqual({ todo: 2, in_progress: 1, done: 1, overdue: 1 });
  });

  it('is not shadowed by the update route', async () => {
    const res = await request(app).get('/tasks/stats');

    expect(res.body).not.toHaveProperty('id');
  });
});

describe('POST /tasks', () => {
  it('creates a task and returns 201', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'Write tests', priority: 'high' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: 'Write tests',
      priority: 'high',
      status: 'todo',
      description: '',
      dueDate: null,
      assignee: null,
      completedAt: null,
    });
    expect(res.body.id).toEqual(expect.any(String));
  });

  it('persists the created task', async () => {
    await request(app).post('/tasks').send({ title: 'Write tests' });

    const res = await request(app).get('/tasks');
    expect(res.body).toHaveLength(1);
  });

  it('rejects a body with no title', async () => {
    const res = await request(app).post('/tasks').send({ description: 'x' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/title is required/);
    expect(taskService.getAll()).toEqual([]);
  });

  it('rejects an invalid status', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'x', status: 'pending' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/status must be one of/);
  });

  it('rejects an invalid dueDate', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'x', dueDate: 'yesterday' });

    expect(res.status).toBe(400);
  });

  it('ignores unknown fields', async () => {
    const res = await request(app)
      .post('/tasks')
      .send({ title: 'x', id: 'chosen-by-client', completedAt: 'now' });

    expect(res.body.id).not.toBe('chosen-by-client');
    expect(res.body.completedAt).toBeNull();
  });
});

describe('PUT /tasks/:id', () => {
  it('updates a task and returns it', async () => {
    const task = seed({ title: 'a', priority: 'low' });

    const res = await request(app)
      .put(`/tasks/${task.id}`)
      .send({ title: 'b', status: 'in_progress' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      title: 'b',
      status: 'in_progress',
      priority: 'low',
    });
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app).put('/tasks/nope').send({ title: 'b' });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });

  it('rejects an invalid payload before touching the store', async () => {
    const task = seed({ title: 'a' });

    const res = await request(app).put(`/tasks/${task.id}`).send({ title: '' });

    expect(res.status).toBe(400);
    expect(taskService.findById(task.id).title).toBe('a');
  });

  it('validates the payload before checking whether the task exists', async () => {
    const res = await request(app).put('/tasks/nope').send({ status: 'bad' });

    expect(res.status).toBe(400);
  });
});

describe('DELETE /tasks/:id', () => {
  it('deletes a task and returns 204 with no body', async () => {
    const task = seed();

    const res = await request(app).delete(`/tasks/${task.id}`);

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect(taskService.getAll()).toEqual([]);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app).delete('/tasks/nope');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });

  it('returns 404 when the same task is deleted twice', async () => {
    const task = seed();
    await request(app).delete(`/tasks/${task.id}`);

    const res = await request(app).delete(`/tasks/${task.id}`);
    expect(res.status).toBe(404);
  });
});

describe('PATCH /tasks/:id/complete', () => {
  it('marks a task as done', async () => {
    const task = seed({ status: 'todo' });

    const res = await request(app).patch(`/tasks/${task.id}/complete`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('done');
    expect(Date.parse(res.body.completedAt)).not.toBeNaN();
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app).patch('/tasks/nope/complete');

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });

  it('removes the task from the overdue count', async () => {
    const task = seed({ dueDate: past() });
    await request(app).patch(`/tasks/${task.id}/complete`);

    const res = await request(app).get('/tasks/stats');
    expect(res.body.overdue).toBe(0);
  });

  it('is idempotent in status when called twice', async () => {
    const task = seed();
    await request(app).patch(`/tasks/${task.id}/complete`);

    const res = await request(app).patch(`/tasks/${task.id}/complete`);
    expect(res.body.status).toBe('done');
  });
});

describe('PATCH /tasks/:id/assign', () => {
  it('assigns a task and returns the updated task', async () => {
    const task = seed();

    const res = await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: 'Ada Lovelace' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: task.id, assignee: 'Ada Lovelace' });
  });

  it('persists the assignee', async () => {
    const task = seed();
    await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: 'Ada' });

    const res = await request(app).get('/tasks');
    expect(res.body[0].assignee).toBe('Ada');
  });

  it('trims surrounding whitespace', async () => {
    const task = seed();

    const res = await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: '  Ada  ' });

    expect(res.body.assignee).toBe('Ada');
  });

  it('reassigns a task that already has an assignee', async () => {
    const task = seed();
    await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: 'Ada' });

    const res = await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: 'Grace' });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBe('Grace');
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app)
      .patch('/tasks/nope/assign')
      .send({ assignee: 'Ada' });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Task not found');
  });

  it('returns 400 when assignee is missing', async () => {
    const task = seed();

    const res = await request(app).patch(`/tasks/${task.id}/assign`).send({});

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/assignee is required/);
  });

  it('returns 400 for an empty assignee', async () => {
    const task = seed();

    const res = await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: '' });

    expect(res.status).toBe(400);
    expect(taskService.findById(task.id).assignee).toBeNull();
  });

  it('returns 400 for a whitespace-only assignee', async () => {
    const task = seed();

    const res = await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: '   ' });

    expect(res.status).toBe(400);
  });

  it('returns 400 for a non-string assignee', async () => {
    const task = seed();

    const res = await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: 42 });

    expect(res.status).toBe(400);
  });

  it('returns 400 for an assignee longer than 100 characters', async () => {
    const task = seed();

    const res = await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: 'a'.repeat(101) });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/100 characters or fewer/);
  });

  it('validates the body before checking whether the task exists', async () => {
    const res = await request(app).patch('/tasks/nope/assign').send({});

    expect(res.status).toBe(400);
  });

  it('leaves the assignee in place when the task is completed', async () => {
    const task = seed();
    await request(app)
      .patch(`/tasks/${task.id}/assign`)
      .send({ assignee: 'Ada' });

    const res = await request(app).patch(`/tasks/${task.id}/complete`);
    expect(res.body.assignee).toBe('Ada');
  });
});

describe('error handling', () => {
  let consoleError;

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it.failing('BUG #10: returns 400 for a malformed JSON body', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Content-Type', 'application/json')
      .send('{"title": ');

    expect(res.status).toBe(400);
  });

  it('does not leak the stack trace on an unhandled error', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Content-Type', 'application/json')
      .send('{"title": ');

    expect(res.body).toEqual({ error: 'Internal server error' });
  });
});
