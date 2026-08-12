export interface IKeyboardNavItem {
  id: string;
  startMs: number;
  label: string;
}

export interface IKeyboardNavHost {
  getItems(): IKeyboardNavItem[];
  select(id: string): void;
  open(id: string): void;
  clear(): void;
}

export class TimelineKeyboardNav {
  private _container: HTMLElement;
  private _host: IKeyboardNavHost;
  private _live: HTMLElement;
  private _currentId: string | undefined;

  public constructor(container: HTMLElement, host: IKeyboardNavHost, label: string) {
    this._container = container;
    this._host = host;
    container.tabIndex = 0;
    container.setAttribute('role', 'application');
    container.setAttribute('aria-label', label);
    this._live = document.createElement('div');
    this._live.className = 'tcSrOnly';
    this._live.setAttribute('aria-live', 'polite');
    container.appendChild(this._live);
    container.addEventListener('keydown', this._onKeyDown);
  }

  public destroy(): void {
    this._container.removeEventListener('keydown', this._onKeyDown);
    if (this._live.parentNode) {
      this._live.parentNode.removeChild(this._live);
    }
  }

  private _onKeyDown = (event: KeyboardEvent): void => {
    const key: string = event.key;
    if (key === 'Enter') {
      if (this._currentId !== undefined) {
        event.preventDefault();
        this._host.open(this._currentId);
      }
      return;
    }
    if (key === 'Escape') {
      this._currentId = undefined;
      this._host.clear();
      this._live.textContent = '';
      return;
    }
    let step: number | 'home' | 'end';
    if (key === 'ArrowRight' || key === 'ArrowDown') {
      step = 1;
    } else if (key === 'ArrowLeft' || key === 'ArrowUp') {
      step = -1;
    } else if (key === 'Home') {
      step = 'home';
    } else if (key === 'End') {
      step = 'end';
    } else {
      return;
    }
    const items: IKeyboardNavItem[] = this._host
      .getItems()
      .sort((a: IKeyboardNavItem, b: IKeyboardNavItem) => a.startMs - b.startMs);
    if (items.length === 0) {
      return;
    }
    event.preventDefault();
    let index: number = -1;
    for (let i = 0; i < items.length; i++) {
      if (items[i].id === this._currentId) {
        index = i;
        break;
      }
    }
    if (step === 'home') {
      index = 0;
    } else if (step === 'end') {
      index = items.length - 1;
    } else if (index === -1) {
      index = step === 1 ? 0 : items.length - 1;
    } else {
      index = Math.min(items.length - 1, Math.max(0, index + step));
    }
    const item: IKeyboardNavItem = items[index];
    this._currentId = item.id;
    this._host.select(item.id);
    this._live.textContent = `${item.label} (${index + 1} of ${items.length})`;
  };
}
