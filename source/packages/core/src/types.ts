// The parts of Jellyfin's data model the app uses.
export type ImageType = 'Primary' | 'Backdrop' | 'Logo' | 'Thumb' | 'Banner';
export interface UserData { PlaybackPositionTicks: number; PlayCount: number; IsFavorite: boolean; Played: boolean; PlayedPercentage?: number; UnplayedItemCount?: number; LastPlayedDate?: string }
export interface Person { Id: string; Name: string; Role?: string; Type: string; PrimaryImageTag?: string }
export interface Chapter { StartPositionTicks: number; Name: string; ImageTag?: string }
export interface MediaStream { Index: number; Type: 'Video' | 'Audio' | 'Subtitle' | string; Codec?: string; Language?: string; Title?: string; DisplayTitle?: string; IsDefault?: boolean; IsForced?: boolean; IsExternal?: boolean; IsTextSubtitleStream?: boolean; IsHearingImpaired?: boolean; Width?: number; Height?: number; BitRate?: number; Channels?: number; ChannelLayout?: string; VideoRange?: string; VideoRangeType?: string; Profile?: string; RealFrameRate?: number; DeliveryMethod?: string; DeliveryUrl?: string }
export interface MediaSource { Id: string; Name?: string; Container?: string; Size?: number; Bitrate?: number; RunTimeTicks?: number; MediaStreams?: MediaStream[]; SupportsDirectPlay?: boolean; SupportsDirectStream?: boolean; SupportsTranscoding?: boolean; TranscodingUrl?: string; TranscodingSubProtocol?: string; DefaultAudioStreamIndex?: number; DefaultSubtitleStreamIndex?: number; ETag?: string; LiveStreamId?: string }
export interface TrickplayInfo { Width: number; Height: number; TileWidth: number; TileHeight: number; ThumbnailCount: number; Interval: number; Bandwidth?: number }
export interface Item {
  Id: string; Name: string; SortName?: string; Type: string; ServerId?: string; OriginalTitle?: string; Overview?: string; Taglines?: string[];
  ProductionYear?: number; PremiereDate?: string; EndDate?: string; Status?: string; DateCreated?: string; OfficialRating?: string; CommunityRating?: number; CriticRating?: number;
  RunTimeTicks?: number; Genres?: string[]; GenreItems?: { Id: string; Name: string }[]; Studios?: { Id: string; Name: string }[]; People?: Person[]; Tags?: string[];
  SeriesId?: string; SeriesName?: string; SeasonId?: string; SeasonName?: string; IndexNumber?: number; IndexNumberEnd?: number; ParentIndexNumber?: number; ChildCount?: number; RecursiveItemCount?: number;
  ImageTags?: Record<string, string>; BackdropImageTags?: string[]; ImageBlurHashes?: Record<string, Record<string, string>>;
  ParentBackdropItemId?: string; ParentBackdropImageTags?: string[]; ParentLogoItemId?: string; ParentLogoImageTag?: string; ParentThumbItemId?: string; ParentThumbImageTag?: string; SeriesPrimaryImageTag?: string; PrimaryImageAspectRatio?: number;
  UserData?: UserData; MediaSources?: MediaSource[]; MediaStreams?: MediaStream[]; Chapters?: Chapter[]; Trickplay?: Record<string, Record<string, TrickplayInfo>>; RemoteTrailers?: { Url: string; Name?: string }[]; LocalTrailerCount?: number; SpecialFeatureCount?: number;
  ProviderIds?: Record<string, string>; ExternalUrls?: { Name: string; Url: string }[]; CollectionType?: string; MediaType?: string; IsFolder?: boolean; Width?: number; Height?: number; HasSubtitles?: boolean; CanDownload?: boolean; Album?: string; AlbumArtist?: string;
}
export interface Page { Items: Item[]; TotalRecordCount: number; StartIndex: number }
export interface UserConfig { AudioLanguagePreference?: string; SubtitleLanguagePreference?: string; SubtitleMode?: string; PlayDefaultAudioTrack?: boolean; EnableNextEpisodeAutoPlay?: boolean; [k: string]: unknown }
export interface User { Id: string; Name: string; ServerId?: string; PrimaryImageTag?: string; HasPassword?: boolean; HasConfiguredPassword?: boolean; Configuration?: UserConfig; Policy?: { IsAdministrator?: boolean; IsDisabled?: boolean; /** Who checks the password: Jellyfin itself, or a plugin such as LDAP or single sign-on. */ AuthenticationProviderId?: string; EnableContentDownloading?: boolean; MaxParentalRating?: number } }
export interface ServerInfo { ServerName: string; Version: string; Id: string; StartupWizardCompleted?: boolean }
export interface Segment { Id: string; Type: 'Intro' | 'Outro' | 'Recap' | 'Preview' | 'Commercial' | string; StartTicks: number; EndTicks: number }
/** What the companion plugin says it can do. Absent when the plugin is not installed. */
export interface Companion { version: string; previews: boolean; popular: boolean; youtube?: boolean; /** Has a page through which an installed TV app reaches YouTube. */ tubePage?: boolean; trailers?: boolean; classicUrl: string; ssoProviders: { name: string; url: string }[]; serverName?: string }
export const TICKS = 10_000_000;
