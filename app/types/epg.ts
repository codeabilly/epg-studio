export type ProgrammeFilterMatchMode = 'contains' | 'starts_with' | 'ends_with' | 'exact';

export interface Source {
  id: string;
  name: string;
  url: string;
  programme_filter: string | null;
  programme_filter_match_mode: ProgrammeFilterMatchMode;
  programme_filter_case_sensitive: boolean;
  last_fetched_at: string | null;
  status: 'ready' | 'fetching' | 'error';
  error_message: string | null;
  channel_count: number;
  programme_count: number;
  created_at: string;
}

export interface Channel {
  id: string;
  source_id: string;
  source_name: string;
  xml_id: string;
  display_name: string;
  icon_url: string | null;
  channel_url: string | null;
  programme_count: number;
  now_playing?: CurrentProgrammePreview | null;
}

export interface Programme {
  id: string;
  source_id: string;
  channel_xml_id: string;
  start_time: string;
  stop_time: string;
  start_iso: string | null;
  stop_iso: string | null;
  title: string;
  sub_title: string | null;
  description: string | null;
  category: string | null;
  episode_num: string | null;
  icon_url: string | null;
  rating: string | null;
  lang: string | null;
}

export interface Preset {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  total_channels: number;
  selected_channels: number;
}

export interface PresetChannelSourceItem {
  id: string;
  preset_channel_id: string;
  source_id: string;
  channel_xml_id: string;
  priority: number;
  source_name: string;
  channel_display_name: string | null;
  programme_count: number;
  is_active_winner: boolean;
}

export interface CurrentProgrammePreview {
  title: string;
  sub_title: string | null;
  description: string | null;
  start_iso: string | null;
  stop_iso: string | null;
  start_time: string;
  stop_time: string;
}

export interface PresetChannel {
  id: string;
  preset_id: string;
  output_channel_id: string;
  output_display_name: string;
  output_icon_url: string | null;
  is_selected: number;
  sort_order: number;
  sources: PresetChannelSourceItem[];
  active_source_name: string | null;
  active_channel_xml_id: string | null;
  active_programme_count: number;
  now_playing: CurrentProgrammePreview | null;
}

export interface ExportPreview {
  channelCount: number;
  programmeCount: number;
  xmlBytes: number;
  gzBytes: number;
  truncated: boolean;
  totalLines: number;
  xmlPreview: string;
}

export interface UpdatePresetXmlResult {
  dryRun: boolean;
  matchedCount: number;
  addedCount: number;
  removedCount: number;
  added: Array<{
    output_channel_id: string;
    output_display_name: string;
  }>;
  missing: Array<{
    id: string;
    output_channel_id: string;
    output_display_name: string;
  }>;
}

export type UpdateXmlResult = UpdatePresetXmlResult;

export interface PresetChannelOption {
  id: string;
  preset_id: string;
  preset_name: string;
  preset_slug: string;
  output_channel_id: string;
  output_display_name: string;
  output_icon_url: string | null;
  sources_count: number;
  active_source_name: string | null;
  active_channel_xml_id: string | null;
  active_programme_count: number;
  now_playing: CurrentProgrammePreview | null;
}

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  total_channels: number;
  selected_channels: number;
}

export interface ProjectChannelPresetItem {
  id: string;
  project_channel_id: string;
  preset_channel_id: string;
  priority: number;
  preset_id: string;
  preset_name: string;
  preset_slug: string;
  preset_channel_display_name: string;
  preset_channel_output_id: string;
  sources_count: number;
  active_source_name: string | null;
  active_channel_xml_id: string | null;
  active_programme_count: number;
  now_playing: CurrentProgrammePreview | null;
  is_active_winner: boolean;
}

export interface ProjectChannel {
  id: string;
  project_id: string;
  output_channel_id: string;
  output_display_name: string;
  output_icon_url: string | null;
  is_selected: number;
  sort_order: number;
  presets: ProjectChannelPresetItem[];
  active_preset_name: string | null;
  active_preset_channel_name: string | null;
  active_source_name: string | null;
  active_channel_xml_id: string | null;
  active_programme_count: number;
  now_playing: CurrentProgrammePreview | null;
}
