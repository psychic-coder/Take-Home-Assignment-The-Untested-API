const taskService = require('../src/services/taskService');

const DAY = 24 * 60 * 60 * 1000;
const past = () => new Date(Date.now() - DAY).toISOString();
const future = () => new Date(Date.now() + DAY).toISOString();

beforeEach(() => {
  taskService._reset();
});

describe('create', () => {
  it('applies defaults when only a title is given', () => {
    const task = taskService.create({ title: 'Write tests' });

    expect(task).toMatchObject({
      title: 'Write tests',
      description: '',
      status: 'todo',
      priority: 'medium',
      dueDate: null,
      assignee: null,
      completedAt: null,
    });
    expect(task.id).toEqual(expect.any(String));
    expect(Date.parse(task.createdAt)).not.toBeNaN();
  });

  it('keeps the values it is given', () => {
    const due = future();
    const task = taskService.create({
      title: 'Ship it',
      description: 'to production',
      status: 'in_progress',
      priority: 'high',
      dueDate: due,
    });

    expect(task).toMatchObject({
      description: 'to production',
      status: 'in_progress',
      priority: 'high',
      dueDate: due,
    });
  });

  it('stores the task and gives each one a unique id', () => {
    const a = taskService.create({ title: 'a' });
    const b = taskService.create({ title: 'b' });

    expect(a.id).not.toBe(b.id);
    expect(taskService.getAll()).toHaveLength(2);
  });
});

describe('getAll', () => {
  it('returns an empty array when there are no tasks', () => {
    expect(taskService.getAll()).toEqual([]);
  });

  it('returns a copy so callers cannot mutate the store', () => {
    taskService.create({ title: 'a' });

    const list = taskService.getAll();
    list.pop();

    expect(taskService.getAll()).toHaveLength(1);
  });
});

describe('findById', () => {
  it('returns the matching task', () => {
    const created = taskService.create({ title: 'a' });
    expect(taskService.findById(created.id)).toEqual(created);
  });

  it('returns undefined for an unknown id', () => {
    expect(taskService.findById('nope')).toBeUndefined();
  });
});

describe('getByStatus', () => {
  beforeEach(() => {
    taskService.create({ title: 'a', status: 'todo' });
    taskService.create({ title: 'b', status: 'done' });
    taskService.create({ title: 'c', status: 'in_progress' });
  });

  it('returns only tasks with the given status', () => {
    const result = taskService.getByStatus('done');

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('b');
  });

  it('returns an empty array when no task matches', () => {
    taskService._reset();
    expect(taskService.getByStatus('todo')).toEqual([]);
  });

  it.failing('BUG #2: matches the status exactly, not as a substring', () => {
    expect(taskService.getByStatus('do')).toEqual([]);
  });

  it.failing('BUG #2: an empty status does not match every task', () => {
    expect(taskService.getByStatus('')).toEqual([]);
  });
});

describe('getPaginated', () => {
  beforeEach(() => {
    for (let i = 1; i <= 25; i++) {
      taskService.create({ title: `task ${i}` });
    }
  });

  it('returns the first page for page 1', () => {
    const result = taskService.getPaginated(1, 10);

    expect(result).toHaveLength(10);
    expect(result[0].title).toBe('task 1');
    expect(result[9].title).toBe('task 10');
  });

  it('returns the second page for page 2', () => {
    const result = taskService.getPaginated(2, 10);

    expect(result[0].title).toBe('task 11');
    expect(result[9].title).toBe('task 20');
  });

  it('returns a partial last page', () => {
    expect(taskService.getPaginated(3, 10)).toHaveLength(5);
  });

  it('returns an empty array past the end', () => {
    expect(taskService.getPaginated(99, 10)).toEqual([]);
  });

  it('returns everything when the limit exceeds the number of tasks', () => {
    expect(taskService.getPaginated(1, 500)).toHaveLength(25);
  });

  it('does not read backwards from the end for a page below 1', () => {
    expect(taskService.getPaginated(0, 10)[0].title).toBe('task 1');
    expect(taskService.getPaginated(-5, 10)[0].title).toBe('task 1');
  });
});

describe('getStats', () => {
  it('returns zeroes for an empty store', () => {
    expect(taskService.getStats()).toEqual({
      todo: 0,
      in_progress: 0,
      done: 0,
      overdue: 0,
    });
  });

  it('counts tasks by status', () => {
    taskService.create({ title: 'a', status: 'todo' });
    taskService.create({ title: 'b', status: 'todo' });
    taskService.create({ title: 'c', status: 'in_progress' });
    taskService.create({ title: 'd', status: 'done' });

    expect(taskService.getStats()).toMatchObject({
      todo: 2,
      in_progress: 1,
      done: 1,
    });
  });

  it('counts an unfinished task with a past dueDate as overdue', () => {
    taskService.create({ title: 'a', dueDate: past() });
    expect(taskService.getStats().overdue).toBe(1);
  });

  it('does not count a future dueDate as overdue', () => {
    taskService.create({ title: 'a', dueDate: future() });
    expect(taskService.getStats().overdue).toBe(0);
  });

  it('does not count a task without a dueDate as overdue', () => {
    taskService.create({ title: 'a' });
    expect(taskService.getStats().overdue).toBe(0);
  });

  it('does not count a completed task as overdue', () => {
    taskService.create({ title: 'a', status: 'done', dueDate: past() });
    expect(taskService.getStats().overdue).toBe(0);
  });
});

describe('update', () => {
  it('merges the given fields into the task', () => {
    const created = taskService.create({ title: 'a', priority: 'low' });
    const updated = taskService.update(created.id, { title: 'b' });

    expect(updated).toMatchObject({ title: 'b', priority: 'low' });
    expect(taskService.findById(created.id).title).toBe('b');
  });

  it('returns null for an unknown id', () => {
    expect(taskService.update('nope', { title: 'b' })).toBeNull();
  });

  it('leaves the task untouched when given no fields', () => {
    const created = taskService.create({ title: 'a' });
    expect(taskService.update(created.id, {})).toEqual(created);
  });

  it.failing('BUG #4: does not let a caller overwrite the id', () => {
    const created = taskService.create({ title: 'a' });
    taskService.update(created.id, { id: 'hijacked' });

    expect(taskService.findById(created.id)).toBeDefined();
  });

  it.failing('BUG #4: does not let a caller overwrite createdAt', () => {
    const created = taskService.create({ title: 'a' });
    const updated = taskService.update(created.id, { createdAt: '1999-01-01' });

    expect(updated.createdAt).toBe(created.createdAt);
  });

  it.failing('BUG #5: clears completedAt when a task moves off done', () => {
    const created = taskService.create({ title: 'a' });
    taskService.completeTask(created.id);
    const updated = taskService.update(created.id, { status: 'todo' });

    expect(updated.completedAt).toBeNull();
  });
});

describe('remove', () => {
  it('deletes the task and returns true', () => {
    const created = taskService.create({ title: 'a' });

    expect(taskService.remove(created.id)).toBe(true);
    expect(taskService.getAll()).toEqual([]);
  });

  it('returns false for an unknown id', () => {
    expect(taskService.remove('nope')).toBe(false);
  });

  it('returns false the second time the same task is removed', () => {
    const created = taskService.create({ title: 'a' });
    taskService.remove(created.id);

    expect(taskService.remove(created.id)).toBe(false);
  });

  it('leaves the other tasks in place', () => {
    const a = taskService.create({ title: 'a' });
    taskService.create({ title: 'b' });
    taskService.remove(a.id);

    expect(taskService.getAll().map((t) => t.title)).toEqual(['b']);
  });
});

describe('completeTask', () => {
  it('sets status to done and stamps completedAt', () => {
    const created = taskService.create({ title: 'a' });
    const completed = taskService.completeTask(created.id);

    expect(completed.status).toBe('done');
    expect(Date.parse(completed.completedAt)).not.toBeNaN();
    expect(taskService.findById(created.id).status).toBe('done');
  });

  it('returns null for an unknown id', () => {
    expect(taskService.completeTask('nope')).toBeNull();
  });

  it.failing('BUG #3: preserves the priority of a completed task', () => {
    const created = taskService.create({ title: 'a', priority: 'high' });
    expect(taskService.completeTask(created.id).priority).toBe('high');
  });
});

describe('assign', () => {
  it('stores the assignee on the task', () => {
    const created = taskService.create({ title: 'a' });
    const assigned = taskService.assign(created.id, 'Ada');

    expect(assigned.assignee).toBe('Ada');
    expect(taskService.findById(created.id).assignee).toBe('Ada');
  });

  it('overwrites an existing assignee', () => {
    const created = taskService.create({ title: 'a' });
    taskService.assign(created.id, 'Ada');

    expect(taskService.assign(created.id, 'Grace').assignee).toBe('Grace');
  });

  it('leaves the rest of the task untouched', () => {
    const created = taskService.create({ title: 'a', priority: 'high' });
    const assigned = taskService.assign(created.id, 'Ada');

    expect(assigned).toEqual({ ...created, assignee: 'Ada' });
  });

  it('returns null for an unknown id', () => {
    expect(taskService.assign('nope', 'Ada')).toBeNull();
  });
});

describe('_reset', () => {
  it('empties the store', () => {
    taskService.create({ title: 'a' });
    taskService._reset();

    expect(taskService.getAll()).toEqual([]);
  });
});
