import type {
  HeadlessEditor,
  SelectionFormatting,
  CharacterFontLanguage,
  CommandResult,
  FormattingPatch,
  FormattingQueryResult,
} from '@hwpjs/core';
/** Surface 지역 수명 캡처. Core SelectionTarget이나 Native 권한이 아니다. */
export interface SurfaceFormattingCapture {
  readonly state: ReturnType<HeadlessEditor['getEditorState']>;
  readonly value: boolean | 'mixed' | null;
  readonly reason: string | null;
  /** 현재 범위 재검증 뒤 기존 Canvas 명령 접수. Native 반영 성공을 뜻하지 않는다. */
  request(): boolean;
}
export type SurfaceFormattingIntent =
  | {
      readonly kind: 'character-properties';
      readonly properties: Readonly<{ size?: number; bold?: boolean; italic?: boolean }>;
    }
  | { readonly kind: 'underline'; readonly underlineKind: 'none' | 'bottom' | 'center' | 'top' }
  | { readonly kind: 'strike'; readonly enabled: boolean }
  | { readonly kind: 'text-color'; readonly color: string }
  | { readonly kind: 'font-name'; readonly language: CharacterFontLanguage; readonly name: string }
  | { readonly kind: 'font-names'; readonly names: Readonly<Record<CharacterFontLanguage, string>> }
  | { readonly kind: 'alignment'; readonly alignment: string }
  /** 글자 모양·문단 모양 창에서 모은 변경 하나 */
  | {
      readonly kind: 'patch';
      readonly patch: FormattingPatch;
      /** 셀 블록에서만 쓴다. 바로 앞의 편집과 함께 되돌아간다. */
      readonly undoWithPrevious?: true;
    };
export interface SurfaceSelectionFormattingCapture {
  readonly state: ReturnType<HeadlessEditor['getEditorState']>;
  readonly observation: Pick<
    SelectionFormatting,
    'size' | 'bold' | 'italic' | 'underline' | 'strike' | 'textColor' | 'fontNames' | 'align'
  >;
  readonly reasons: {
    readonly fontNamesAvailableReason?: string | null;
    /** null이면 여러 문단에 창의 변경을 한 번에 적용할 수 있다. */
    readonly shapeAvailableReason?: string | null;
  } & Pick<
    SelectionFormatting,
    | 'characterAvailableReason'
    | 'underlineAvailableReason'
    | 'strikeAvailableReason'
    | 'textColorAvailableReason'
    | 'fontNameAvailableReasons'
    | 'paragraphAvailableReason'
  >;
  /** 선택 A→B→A, 문서/수명/미확정 입력까지 소유 Surface가 검사한다. */
  current(): boolean;
  /** 선택한 문단들의 현재 값. 표시 자료이며 쓰기 대상을 발급하지 않는다. */
  queryFormatting?(fields: readonly string[], character: boolean): Promise<FormattingQueryResult>;
  /** 인수 없음은 capability 갱신, intent는 현재 범위의 실행 준비. 쓰기/재타깃이 아니다. */
  prepare?(intent?: SurfaceFormattingIntent): Promise<boolean>;
  /** show 뒤 실제 단일 소유 모달과 이 캡처만 결합한다. */
  bindDialog(element: HTMLDialogElement): boolean;
  /** 일회성 접수 여부만 반환한다. Native 반영 성공 결과가 아니다. */
  request(intent: SurfaceFormattingIntent): boolean;
  /** 실제 Core 결과와 ACK 이후 현재 표시 증거. 완료 자체가 성공을 뜻하지 않는다. */
  settledCurrent?(): boolean;
  settle?(): Promise<{ readonly result: CommandResult | null; readonly current: boolean }>;
}
/** 현재 caret의 입력 대기 서식. 문서 편집/Native 결과를 발급하지 않는다. */
export interface SurfaceCaretFormattingCapture {
  readonly mode: 'typing';
  readonly state: SurfaceSelectionFormattingCapture['state'];
  readonly observation: SurfaceSelectionFormattingCapture['observation'];
  readonly reasons: SurfaceSelectionFormattingCapture['reasons'];
  current(): boolean;
  bindDialog(element: HTMLDialogElement): boolean;
  request(intent: SurfaceFormattingIntent): boolean;
  /** 동일 caret에 입력 대기 서식이 접수된 뒤의 현재성. Native ACK가 아니다. */
  appliedCurrent(): boolean;
}
export interface SurfaceFormattingHost {
  /** 표의 셀을 블록으로 골랐는가. 그러면 captureSelectionFormatting이 고른 셀을 다룬다. */
  hasCellBlock?(): boolean;
  captureCaretFormatting?(): SurfaceCaretFormattingCapture | null;
  captureSelectionFormatting?(): SurfaceSelectionFormattingCapture | null;
  captureRangeFormatting?(property: 'underline' | 'strike'): SurfaceFormattingCapture | null;
}
