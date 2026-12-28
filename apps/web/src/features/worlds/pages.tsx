import './world.css'
import { readableChapters } from './work-chat-data'
import { invitationDraftScope, landingPack } from './landing-pack'
import { CharacterRoleplay, EpisodeRoleplay } from './episode-roleplay'
import { CharacterAvatar } from './character-avatar'
import './person-chat.css'
import { ResponsiveArtwork } from '../../lib/responsive-artwork'
import { thumbnailWidths } from '../../lib/images'
import { Icon } from '../post/icons'
import { Button, Layout, SectionHeader, SiteHeader } from '../post/design'
import { chapterLabel, getWorld } from '@anime/shared/knowledge'
import type {
  ChapterCard,
  CharacterCard,
  CharacterDetail,
  SceneDetail,
  WorldCard,
  WorldOverview,
} from '@anime/shared/knowledge'
import { useCallback, useEffect, useState } from 'react'
import { Exploration } from './exploration'
import { explorationSessionId } from '@anime/shared/exploration'
import { WorkChat } from './work-chat'
import { WorkOverview } from './work-overview'
import { workSelection } from './work-selection'
import { episodeRoleplayTarget, roleplaySlug, type EpisodeRoleplayTarget } from './episode-roleplay-links'
import { ChatModes } from './chat-modes'

function WorldTrail({ work }: { work: WorldCard }) {
  return (
    <nav className="world-trail" aria-label="作品导航">
      <a href="/">发现</a>
      <Icon name="right" size={12} />
      <a href={work.href}>{work.title}</a>
    </nav>
  )
}

function PeopleList({ people }: { people: CharacterCard[] }) {
  return (
    <div className="world-cast">
      {people.map((person) => (
        <a key={person.slug} href={person.href}>
          {person.portrait && (
            <ResponsiveArtwork
              reference={person.portrait}
              sizes="52px"
              widths={[240]}
              width="52"
              height="52"
              alt=""
              loading="lazy"
            />
          )}
          <span>
            <strong>{person.name}</strong>
            <small>{person.role}</small>
          </span>
          <Icon name="forward" size={16} />
        </a>
      ))}
    </div>
  )
}

function ChapterList({ work, chapters }: { work: WorldCard; chapters: ChapterCard[] }) {
  return (
    <div className="world-chapters">
      {chapters.map((chapter) => (
        <a key={chapter.slug} href={chapter.href}>
          {chapter.image && (
            <ResponsiveArtwork
              className="chapter-thumb"
              reference={chapter.image}
              sizes="auto, (max-width: 600px) calc(100vw - 32px), clamp(100px, 18vw, 184px)"
              widths={thumbnailWidths}
              alt=""
              loading="lazy"
            />
          )}
          <div>
            <small>{chapterLabel(work, chapter)}</small>
            <h3>{chapter.title}</h3>
            <p>{chapter.intro}</p>
          </div>
          <Icon name="arrow" size={18} />
        </a>
      ))}
    </div>
  )
}

export function WorkPage({ search = '', ...world }: WorldOverview & { search?: string }) {
  const params = new URLSearchParams(search)
  const session = explorationSessionId(params.get('session'))
  const selected = workSelection(world, params)
  const roleScene = params.get('roleScene')
  const prompt = (params.get('prompt') ?? '').trim().slice(0, 600)
  const character = params.get('roleCharacter') ?? undefined
  const packInvitation = !params.has('mode') && (landingPack(search) || params.get('ops_preview') === '1')
  const validTarget = ['chapter', 'roleScene', 'roleCharacter', 'prompt'].every(key => params.getAll(key).length <= 1)
    && (!params.has('roleScene') || roleplaySlug(roleScene)) && (character === undefined || roleplaySlug(character))
  let target: EpisodeRoleplayTarget | undefined
  if (!session && (params.has('roleScene') || params.has('roleCharacter') || (packInvitation && (params.has('chapter') || params.has('latestRevision'))))) {
    if (params.has('latestRevision')) {
      const invitation = new URLSearchParams(params)
      if (!invitation.has('roleplay')) invitation.set('roleplay', '1')
      target = episodeRoleplayTarget(invitation)
    }
    if (!selected.chapter || !validTarget || (target && target.kind !== 'scene')) {
      return <><SiteHeader active="works" /><main id="main" className="episode-roleplay-page">
        <p role="status">这条角色链接不完整或本集已下线。</p><a href={world.work.href}>查看作品</a>
      </main></>
    }
  }
  if (!session && selected.chapter && validTarget && (roleScene || character || packInvitation)) {
    return <>
      <SiteHeader active="works" />
      <main id="main" className="episode-roleplay-page conversation-landing">
        <EpisodeRoleplay work={world.work.slug} chapter={selected.chapter.slug} isolated target={target}
          invitation={{ title: world.work.title, scene: roleScene || '', character, prompt, cast: world.characters,
            packScope: invitationDraftScope(search) }}/>
      </main>
    </>
  }
  if (session || params.get('explore') === '1' || params.has('prompt')) {
    return <Exploration work={world.work} overview={world} chatView={WorkChat} routeSession={session} {...(session ? {} : selected)}
      workEntry={params.get('contextKind') === 'work'} chapters={world.chapters ?? world.storylines.flatMap(line => line.chapters)} scenes={world.scenes} />
  }
  return <WorkOverview key={world.work.slug} world={world}/>
}
export function PersonPage(props: CharacterDetail) {
  return <PersonChat key={props.work.slug + '/' + props.character.slug} {...props}/>
}

function PersonChat({ work, character, appearances, intro, characterTopics }: CharacterDetail) {
  // Preserve a reader's draft and scroll position while switching conversations.
  const [mode, setMode] = useState<'role' | 'folio'>('role')
  const [visited, setVisited] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const noScene = useCallback(() => { setUnavailable(true); setVisited(true) }, [])
  const ask = unavailable || mode === 'folio'
  useEffect(() => {
    function fromLocation() {
      const params = new URLSearchParams(location.search)
      const discussion = params.get('discussion')
      const folio = location.hash === '#exploration' || discussion === '1' ||
        (discussion !== '0' && (params.get('explore') === '1' || !!explorationSessionId(params.get('session'))))
      if (folio) setVisited(true)
      setMode(folio ? 'folio' : 'role')
    }
    fromLocation()
    window.addEventListener('popstate', fromLocation)
    window.addEventListener('hashchange', fromLocation)
    return () => {
      window.removeEventListener('popstate', fromLocation)
      window.removeEventListener('hashchange', fromLocation)
    }
  }, [])
  function choose(folio: boolean) {
    if (!folio && unavailable) {
      setUnavailable(false)
      setAttempt(n => n + 1)
    }
    const url = new URL(location.href)
    if (url.hash === '#exploration') url.hash = ''
    if (folio || url.searchParams.has('session') || url.searchParams.get('explore') === '1')
      url.searchParams.set('discussion', folio ? '1' : '0')
    else url.searchParams.delete('discussion')
    history.replaceState(history.state, '', url)
    if (folio) setVisited(true)
    setMode(folio ? 'folio' : 'role')
  }
  return <Layout active="cast">
    <div className="person-chat" data-mode={ask ? 'folio' : 'role'} data-actor={work.slug + '/' + character.slug}>
      <header className="person-chat-card">
        <a href="#character-intro" className="person-chat-avatar" aria-label={'查看' + character.name + '资料'}>
          <CharacterAvatar name={character.name} portrait={character.portrait} size={46}/>
        </a>
        <div>
          <h1>{character.name}</h1>
          <a className="person-chat-work" href={work.href}><span>{work.title}</span><Icon name="right" size={12}/></a>
        </div>
        <ChatModes name={character.name} ask={ask} choose={choose}/>
      </header>
      <div className="person-chat-role" hidden={ask}>
        <CharacterRoleplay key={attempt} work={work} character={character} appearances={appearances} active={!ask} onUnavailable={noScene}/>
      </div>
      {visited && <div className="person-chat-qa" hidden={!ask}>
        {unavailable && <p role="status">暂未找到可聊场次，可以先问 Folio。<button type="button" onClick={() => choose(false)}>重新查找</button></p>}
        <Exploration work={work} person={character} characterTopics={characterTopics} chapters={appearances}/>
      </div>}
    </div>
    <div className="world-body person-chat-about">
      <section className="world-section" id="character-intro">
        <SectionHeader>{character.name} · {character.role}</SectionHeader>
        {intro && <p className="person-bio">{intro}</p>}
        <a className="person-work-link" href={work.href + '?explore=1'}>进入作品对话 <Icon name="forward" size={13}/></a>
      </section>
      {appearances.length > 0 && <section className="world-section" aria-label="出场章节">
        <SectionHeader>出场章节</SectionHeader>
        <ChapterList work={work} chapters={appearances}/>
      </section>}
    </div>
  </Layout>
}

type ChapterContext = { world: WorldOverview; chapter: ChapterCard }

// Keep old chapter URLs and their session/position, but render the full work
// conversation, including its history, chapter navigation and role selector.
function ChapterWorkspace({ world, chapter, unavailable }: ChapterContext & { unavailable?: boolean }) {
  return <Exploration work={world.work} overview={world} chatView={WorkChat} chapterEntry chapter={chapter}
    unavailableRoleplayChapter={unavailable ? chapter.slug : undefined}
    chapters={readableChapters(world)} scenes={world.scenes}/>
}

export function ChapterPage(props: { discussion: ChapterContext } | {
  work: string; chapter: string; target?: EpisodeRoleplayTarget
}) {
  if ('discussion' in props) return <ChapterWorkspace {...props.discussion}/>
  return <EpisodeRoleplay {...props} isolated fallback={<ChapterFallback key={props.work + '/' + props.chapter} work={props.work} chapter={props.chapter}/>}/>
}

function ChapterFallback({ work, chapter }: { work: string; chapter: string }) {
  const [page, setPage] = useState<ChapterContext | null>()
  useEffect(() => {
    let active = true
    void getWorld(work).then(world => {
      const selected = readableChapters(world).find(item => item.slug === chapter)
      if (active) setPage(selected && world.work.slug === work ? { world, chapter: selected } : null)
    }).catch(() => { if (active) setPage(null) })
    return () => { active = false }
  }, [work, chapter])
  if (page) return <ChapterWorkspace {...page} unavailable/>
  return <Layout active="works"><p role="status">{page === undefined ? '正在打开作品对话…' :
    <>这集暂时打不开。 <a href={'/work/' + work}>返回作品</a></>}</p></Layout>
}

export function ScenePage({ work, chapter, scene, scene_cast }: SceneDetail) {
  return (
    <Layout active="works">
      <WorldTrail work={work} />
      <article className="column world-reading">
        <small className="world-kicker">{chapterLabel(work, chapter)} · {chapter.title}</small>
        <h1>{scene.title}</h1>
        <p>{scene.text}</p>
        <Button href={chapter.href}>聊聊这一集</Button>
        <Exploration work={work} chapter={chapter} scene={scene} />
        {scene_cast.length > 0 && <section className="world-section">
          <SectionHeader>出场角色</SectionHeader>
          <PeopleList people={scene_cast} />
        </section>}
      </article>
    </Layout>
  )
}
