const {
  validateCreateTask,
  validateUpdateTask,
  validateAssign,
} = require('../src/utils/validators');

describe('validateCreateTask', () => {
  it('accepts a body with only a title', () => {
    expect(validateCreateTask({ title: 'Write tests' })).toBeNull();
  });

  it('accepts a fully specified body', () => {
    const error = validateCreateTask({
      title: 'Write tests',
      description: 'cover the service layer',
      status: 'in_progress',
      priority: 'high',
      dueDate: '2030-01-01T00:00:00.000Z',
    });
    expect(error).toBeNull();
  });

  it('rejects a missing title', () => {
    expect(validateCreateTask({})).toMatch(/title is required/);
  });

  it('rejects a non-string title', () => {
    expect(validateCreateTask({ title: 42 })).toMatch(/title is required/);
  });

  it('rejects a whitespace-only title', () => {
    expect(validateCreateTask({ title: '   ' })).toMatch(/title is required/);
  });

  it('rejects an unknown status', () => {
    expect(validateCreateTask({ title: 'x', status: 'pending' })).toMatch(
      /status must be one of/
    );
  });

  it('rejects an unknown priority', () => {
    expect(validateCreateTask({ title: 'x', priority: 'urgent' })).toMatch(
      /priority must be one of/
    );
  });

  it('rejects an unparseable dueDate', () => {
    expect(validateCreateTask({ title: 'x', dueDate: 'not-a-date' })).toMatch(
      /dueDate must be a valid ISO date string/
    );
  });

  it('allows a null dueDate', () => {
    expect(validateCreateTask({ title: 'x', dueDate: null })).toBeNull();
  });
});

describe('validateUpdateTask', () => {
  it('accepts an empty body', () => {
    expect(validateUpdateTask({})).toBeNull();
  });

  it('accepts a partial update', () => {
    expect(validateUpdateTask({ status: 'done' })).toBeNull();
  });

  it('rejects a blank title when title is present', () => {
    expect(validateUpdateTask({ title: '  ' })).toMatch(
      /title must be a non-empty string/
    );
  });

  it('rejects a non-string title when title is present', () => {
    expect(validateUpdateTask({ title: [] })).toMatch(
      /title must be a non-empty string/
    );
  });

  it('rejects an unknown status', () => {
    expect(validateUpdateTask({ status: 'archived' })).toMatch(
      /status must be one of/
    );
  });

  it('rejects an unknown priority', () => {
    expect(validateUpdateTask({ priority: 'critical' })).toMatch(
      /priority must be one of/
    );
  });

  it('rejects an unparseable dueDate', () => {
    expect(validateUpdateTask({ dueDate: '31/12/2030' })).toMatch(
      /dueDate must be a valid ISO date string/
    );
  });

  it.failing('BUG #6: rejects an empty-string status', () => {
    expect(validateUpdateTask({ status: '' })).toMatch(/status must be one of/);
  });

  it.failing('BUG #6: rejects an empty-string priority', () => {
    expect(validateUpdateTask({ priority: '' })).toMatch(
      /priority must be one of/
    );
  });

  it.failing('BUG #6: rejects an empty-string dueDate', () => {
    expect(validateUpdateTask({ dueDate: '' })).toMatch(
      /dueDate must be a valid ISO date string/
    );
  });
});

describe('validateAssign', () => {
  it('accepts a plain name', () => {
    expect(validateAssign({ assignee: 'Ada Lovelace' })).toBeNull();
  });

  it('accepts a name padded with whitespace', () => {
    expect(validateAssign({ assignee: '  Ada  ' })).toBeNull();
  });

  it('rejects a missing assignee', () => {
    expect(validateAssign({})).toMatch(/assignee is required/);
  });

  it('rejects an empty string', () => {
    expect(validateAssign({ assignee: '' })).toMatch(
      /assignee must be a non-empty string/
    );
  });

  it('rejects a whitespace-only string', () => {
    expect(validateAssign({ assignee: '   ' })).toMatch(
      /assignee must be a non-empty string/
    );
  });

  it('rejects a null assignee', () => {
    expect(validateAssign({ assignee: null })).toMatch(
      /assignee must be a non-empty string/
    );
  });

  it('rejects a non-string assignee', () => {
    expect(validateAssign({ assignee: { name: 'Ada' } })).toMatch(
      /assignee must be a non-empty string/
    );
  });

  it('rejects a name longer than 100 characters', () => {
    expect(validateAssign({ assignee: 'a'.repeat(101) })).toMatch(
      /100 characters or fewer/
    );
  });

  it('accepts a name of exactly 100 characters', () => {
    expect(validateAssign({ assignee: 'a'.repeat(100) })).toBeNull();
  });
});
