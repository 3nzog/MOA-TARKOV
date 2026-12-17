// What the search can do besides finding things: open any part of the app and
// switch its tools, each with its shortcut.
import type { TFunction } from 'i18next';
import {
  ArrowsInSimple,
  Binoculars,
  ChatTeardropText,
  ClockCounterClockwise,
  Compass,
  Crosshair,
  DeviceMobile,
  GearSix,
  GridFour,
  ListChecks,
  MapTrifold,
  Package,
  Path,
  Question,
  Scroll,
  Sparkle,
  Target,
  UsersThree,
  Wrench,
} from '@phosphor-icons/react';
import type { HotkeyMap } from '../app/useHotkeys';
import type { SettingsTab } from '../components/SettingsModal';
import type { PlannerTab } from '../planner/PlannerPanel';
import type { RailSection } from '../shell/Spine';
import type { PaletteAction } from './Palette';

/** The app's side of it. Missing: not available here (the phone, outside Windows). */
export interface PaletteHandlers {
  section: (section: RailSection) => void;
  planner: (tab: PlannerTab) => void;
  settings: (tab: SettingsTab) => void;
  route: () => void;
  minimap: () => void;
  compact: () => void;
  follow: () => void;
  grid: () => void;
  phone?: () => void;
  syncLogs: () => void;
  howTo: () => void;
  whatsNew: () => void;
  feedback: () => void;
}

const PLANNER_TABS: readonly PlannerTab[] = ['raid', 'hideout', 'items', 'market', 'quests', 'summary'];
const SETTINGS_TABS: readonly SettingsTab[] = ['general', 'assistant', 'appearance', 'minimap', 'hotkeys', 'party', 'devices', 'integrations', 'about'];

export function paletteActions(t: TFunction, keys: HotkeyMap, on: PaletteHandlers): PaletteAction[] {
  return [
    { id: 'assistant', label: t('rail.assistantTitle'), icon: <Compass />, hotkey: keys.assistant, run: () => on.section('assistant') },
    { id: 'route', label: t('palette.action.route'), icon: <Path />, run: on.route },
    { id: 'raid-prep', label: `${t('rail.plannerTitle')}: ${t('planner.tabs.raid')}`, icon: <ListChecks />, hotkey: keys.raidPrep, run: () => on.planner('raid') },
    { id: 'quest-items', label: t('rail.questItems'), also: ['stash'], icon: <Package />, run: () => on.section('questItems') },
    { id: 'ballistics', label: t('rail.ballistics'), also: ['ammo'], icon: <Target />, run: () => on.section('ballistics') },
    { id: 'gunsmith', label: t('rail.gunsmith'), also: ['weapon'], icon: <Wrench />, run: () => on.section('gunsmith') },
    { id: 'minimap', label: t('palette.action.minimap'), icon: <MapTrifold />, hotkey: keys.minimap, run: on.minimap },
    { id: 'quests', label: t('rail.questsOnMap'), icon: <Scroll />, hotkey: keys.quests, run: () => on.section('quests') },
    { id: 'intel', label: t('palette.action.intel'), also: ['loot', 'spawns'], icon: <Binoculars />, hotkey: keys.intel, run: () => on.section('intel') },
    { id: 'squad', label: t('rail.squadMode'), also: ['party'], icon: <UsersThree />, hotkey: keys.squad, run: () => on.section('squad') },
    ...PLANNER_TABS.filter((tab) => tab !== 'raid').map((tab) => ({
      id: `planner-${tab}`,
      label: `${t('rail.plannerTitle')}: ${t(`planner.tabs.${tab}`)}`,
      icon: <ListChecks />,
      hotkey: tab === 'summary' ? keys.planner : null,
      run: () => on.planner(tab),
    })),
    { id: 'compact', label: t('palette.action.compact'), icon: <ArrowsInSimple />, hotkey: keys.compact, run: on.compact },
    { id: 'follow', label: t('palette.action.follow'), icon: <Crosshair />, hotkey: keys.follow, run: on.follow },
    { id: 'grid', label: t('palette.action.grid'), icon: <GridFour />, hotkey: keys.grid, run: on.grid },
    ...(on.phone ? [{ id: 'phone', label: t('rail.phone'), also: ['qr code'], icon: <DeviceMobile />, run: on.phone }] : []),
    ...SETTINGS_TABS.map((tab) => ({
      id: `settings-${tab}`,
      label: `${t('rail.settings')}: ${t(`settings.tabs.${tab}`)}`,
      icon: <GearSix />,
      run: () => on.settings(tab),
    })),
    { id: 'sync-logs', label: t('rail.syncPastLogs'), icon: <ClockCounterClockwise />, run: on.syncLogs },
    { id: 'whats-new', label: t('rail.whatsNew'), also: ['patch notes'], icon: <Sparkle />, run: on.whatsNew },
    { id: 'how-to', label: t('rail.howToUse'), also: ['help'], icon: <Question />, run: on.howTo },
    { id: 'feedback', label: t('rail.feedback'), icon: <ChatTeardropText />, run: on.feedback },
  ];
}
