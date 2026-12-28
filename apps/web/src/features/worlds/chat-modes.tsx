import { sceneCopy } from './scene-copy'

/** The same controls on a character card and an episode deep link. */
export function ChatModes({ name, ask, choose }: {
  name: string; ask: boolean; choose: (ask: boolean) => void
}) {
  const role = sceneCopy.role.replace('{name}', name)
  return <div role="group" aria-label="对话方式" className="person-chat-modes">
    <button type="button" aria-pressed={!ask} onClick={() => choose(false)}>
      {Array.from(name).length > 3
        ? <><span className="mode-full">{role}</span><span className="mode-compact">角色对话</span></>
        : role}
    </button>
    <button type="button" aria-pressed={ask} onClick={() => choose(true)}>{sceneCopy.ask}</button>
  </div>
}
