// Pure checklist logic. Store.Get() is read afresh for every write so another
// window's changes are not replaced with a stale render's snapshot.

/** @typedef {{id: string, title: string, completed: boolean, createdAt: number, updatedAt: number}} Todo */
/** @typedef {{schemaVersion: 1, items: Todo[]}} TodoState */
/** @typedef {{item: Todo, index: number}} RemovedTodo */

const MAX_TITLE_LENGTH = 500;

/** @returns {TodoState} */
function emptyState() {
  return { schemaVersion: 1, items: [] };
}

/** @param {unknown} value @returns {string} */
function taskTitle(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Enter a task first.");
  }
  const title = value.trim();
  if (title.length > MAX_TITLE_LENGTH) {
    throw new Error(`Keep the task under ${MAX_TITLE_LENGTH + 1} characters.`);
  }
  return title;
}

/** @param {any} value @returns {TodoState} */
function readState(value) {
  const invalid = () => {
    throw new Error("Saved task data is not recognized. It has not been overwritten.");
  };
  if (!value || value.schemaVersion !== 1 || !Array.isArray(value.items)) {
    return invalid();
  }
  const ids = new Set();
  for (const item of value.items) {
    if (!item || typeof item.id !== "string" || !item.id || ids.has(item.id)
      || typeof item.title !== "string" || !item.title.trim()
      || typeof item.completed !== "boolean"
      || !Number.isFinite(item.createdAt) || !Number.isFinite(item.updatedAt)) {
      return invalid();
    }
    ids.add(item.id);
  }
  return value;
}

/**
 * @param {{Get: () => unknown, Set: (state: TodoState) => void}} store
 * @param {{now?: () => number, createId?: () => string}} [options]
 */
function createTodoStore(store, options = {}) {
  const now = options.now || (() => Date.now());
  const createId = options.createId
    || (() => `${now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
  const get = () => readState(store.Get());
  /** @param {TodoState} state @param {Todo[]} items */
  const save = (state, items) => store.Set({ ...state, items });

  return {
    get,
    /** @param {string} text */
    add(text) {
      const title = taskTitle(text);
      const state = get();
      const id = createId();
      if (!id || state.items.some((item) => item.id === id)) {
        throw new Error("Could not assign a task ID. Please try again.");
      }
      const timestamp = now();
      const item = { id, title, completed: false, createdAt: timestamp, updatedAt: timestamp };
      save(state, [...state.items, item]);
      return item;
    },
    /** @param {string} id @param {string} text @param {string} originalTitle */
    rename(id, text, originalTitle) {
      const title = taskTitle(text);
      const state = get();
      const current = state.items.find((item) => item.id === id);
      if (!current) throw new Error("This task was deleted in another window. Cancel the edit.");
      if (current.title !== originalTitle && current.title !== title) {
        throw new Error("This task was edited in another window. Cancel and reopen the edit.");
      }
      if (current.title === title) return;
      save(state, state.items.map((item) => item.id === id
        ? { ...item, title, updatedAt: now() } : item));
    },
    /** @param {string} id @param {boolean} completed */
    setCompleted(id, completed) {
      const state = get();
      const current = state.items.find((item) => item.id === id);
      if (!current || current.completed === completed) return;
      save(state, state.items.map((item) => item.id === id
        ? { ...item, completed, updatedAt: now() } : item));
    },
    /**
     * Move relative to the current visible list. Swap only the matching slots:
     * hidden tasks keep their positions when ordering an Open/Done view.
     * @param {string} id
     * @param {-1 | 1} direction
     * @param {"all" | "open" | "done"} [filter]
     * @returns {boolean}
     */
    move(id, direction, filter = "all") {
      if (direction !== -1 && direction !== 1) throw new Error("Invalid move direction.");
      if (filter !== "all" && filter !== "open" && filter !== "done") {
        throw new Error("Invalid task filter.");
      }
      const state = get();
      /** @type {number[]} */
      const indices = [];
      state.items.forEach((item, index) => {
        if (filter === "all" || (filter === "done" ? item.completed : !item.completed)) {
          indices.push(index);
        }
      });
      const position = indices.findIndex((index) => state.items[index].id === id);
      const destination = position + direction;
      if (position < 0 || destination < 0 || destination >= indices.length) return false;
      const from = indices[position];
      const to = indices[destination];
      const items = state.items.slice();
      [items[from], items[to]] = [items[to], items[from]];
      save(state, items);
      return true;
    },
    /** @param {string} id @returns {RemovedTodo | null} */
    remove(id) {
      const state = get();
      const index = state.items.findIndex((item) => item.id === id);
      if (index < 0) return null;
      const removed = { item: { ...state.items[index] }, index };
      save(state, state.items.filter((item) => item.id !== id));
      return removed;
    },
    /** @param {RemovedTodo} removed */
    restore(removed) {
      const state = get();
      if (state.items.some((item) => item.id === removed.item.id)) return;
      const items = state.items.slice();
      items.splice(Math.min(Math.max(removed.index, 0), items.length), 0, { ...removed.item });
      save(state, items);
    },
  };
}

module.exports = { createTodoStore, emptyState, readState, taskTitle };
