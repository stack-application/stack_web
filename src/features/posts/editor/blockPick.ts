import { Extension, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface PickedBlock {
  pos: number;
  node: PMNode;
}

/**
 * 고른 범위가 걸친 맨 위 블록들 (2개 이상일 때만, 아니면 빈 목록).
 * 범위가 블록의 맨 앞에서 끝나거나 맨 끝에서 시작하면(글자를 하나도 안 걸침) 그 블록은 뺌.
 */
export function pickedBlocks(state: EditorState): PickedBlock[] {
  const sel = state.selection;
  if (sel.empty || sel instanceof NodeSelection) return [];
  const { from, to } = sel;
  const list: PickedBlock[] = [];
  state.doc.forEach((node, pos) => {
    const end = pos + node.nodeSize;
    if (end <= from || pos >= to) return;
    list.push({ pos, node });
  });
  if (list.length < 2) return [];
  // 걸치기만 한 처음 · 마지막 블록 빼기 (예: 세 번 눌러 줄을 고르면 다음 줄 맨 앞까지 잡힘)
  const touches = (b: PickedBlock) => {
    const a = Math.max(from, b.pos);
    const z = Math.min(to, b.pos + b.node.nodeSize);
    return !b.node.isTextblock || state.doc.textBetween(a, z, '\n', '￼').length > 0 || (a <= b.pos + 1 && z >= b.pos + b.node.nodeSize - 1);
  };
  while (list.length && !touches(list[list.length - 1]!)) list.pop();
  while (list.length && !touches(list[0]!)) list.shift();
  return list.length >= 2 ? list : [];
}

/** 블록들을 통째로 고르기 (메뉴로 바꾼 뒤에도 같은 블록들이 골라진 채로) */
export function selectBlocks(editor: Editor, first: number, last: number) {
  const { doc } = editor.state;
  // 양끝에서 가장 가까운 글자 자리 (양끝이 사진처럼 글자가 없는 블록이면 그 안쪽 블록부터)
  const sel = TextSelection.between(doc.resolve(first), doc.resolve(Math.min(last, doc.content.size)), 1);
  editor.view.dispatch(editor.state.tr.setSelection(sel).setMeta('addToHistory', false));
}

/** 여러 블록을 고르면 각 블록에 옅은 바탕 (어떤 블록이 함께 바뀌는지 보이게) */
export const BlockPick = Extension.create({
  name: 'blockPick',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('blockPick'),
        props: {
          decorations: (state) => {
            if (!this.editor.isEditable) return null;
            const list = pickedBlocks(state);
            if (!list.length) return null;
            return DecorationSet.create(
              state.doc,
              list.map((b) => Decoration.node(b.pos, b.pos + b.node.nodeSize, { class: 'block-picked' })),
            );
          },
        },
      }),
    ];
  },
});

/** 서식 도구의 '블록' 버튼 → 손잡이의 블록 메뉴 (에디터마다 따로, BlockHandle 이 등록) */
export const blockMenu = new WeakMap<Editor, (anchor: HTMLElement) => void>();
