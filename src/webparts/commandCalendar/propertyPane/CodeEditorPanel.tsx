import * as React from 'react';
import { Panel, PanelType } from '@fluentui/react/lib/Panel';
import { DefaultButton, PrimaryButton } from '@fluentui/react/lib/Button';

// Fluent side panel for editors

export type EditorLanguage = 'json' | 'css' | 'html';

export interface ICodeEditorPanelProps {
  title: string;
  value: string;
  onSave: (value: string) => void;
  onDismiss: () => void;
}

interface ICodeEditorPanelState {
  text: string;
}

export class CodeEditorPanel extends React.Component<ICodeEditorPanelProps, ICodeEditorPanelState> {
  public constructor(props: ICodeEditorPanelProps) {
    super(props);
    this.state = { text: props.value };
  }

  public render(): React.ReactElement<ICodeEditorPanelProps> {
    return (
      <Panel
        isOpen
        type={PanelType.medium}
        headerText={this.props.title}
        onDismiss={this.props.onDismiss}
        isFooterAtBottom
        onRenderFooterContent={this._renderFooter}
        closeButtonAriaLabel="Cancel"
      >
        <textarea
          aria-label={this.props.title}
          style={{ width: '100%', height: '60vh', fontFamily: 'monospace', fontSize: 13 }}
          value={this.state.text}
          onChange={(change: React.ChangeEvent<HTMLTextAreaElement>) =>
            this.setState({ text: change.target.value })
          }
        />
      </Panel>
    );
  }

  private _renderFooter = (): React.ReactElement => {
    return (
      <div style={{ display: 'flex', gap: 8 }}>
        <PrimaryButton text="Save" onClick={this._onSave} />
        <DefaultButton text="Cancel" onClick={this.props.onDismiss} />
      </div>
    );
  };

  private _onSave = (): void => {
    this.props.onSave(this.state.text);
  };
}
