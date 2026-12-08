import type { Component } from 'vue';
import {
  Bookmark,
  Briefcase,
  Cpu,
  Flame,
  Folder,
  Globe,
  KeyRound,
  Rocket,
  Shield,
  Star,
  Tag,
  Zap,
} from 'lucide-vue-next';

export const TAG_ICON_MAP: Record<string, Component> = {
  tag: Tag,
  bookmark: Bookmark,
  rocket: Rocket,
  shield: Shield,
  globe: Globe,
  star: Star,
  flame: Flame,
  cpu: Cpu,
  briefcase: Briefcase,
  key: KeyRound,
  zap: Zap,
  folder: Folder,
};

export function resolveTagIcon(name: string): Component {
  return TAG_ICON_MAP[name] ?? Tag;
}
