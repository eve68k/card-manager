export class AsyncLocalStorage<Store> {
  #storeForWholePageLife: Store | undefined;

  run<Result>(store: Store, fn: () => Result): Result {
    this.#storeForWholePageLife = store;
    return fn();
  }

  getStore(): Store | undefined {
    return this.#storeForWholePageLife;
  }
}
