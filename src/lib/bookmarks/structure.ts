export interface TidyMove {
  bookmarkId: string;
  title: string;
  /** URL approved in the preview, for refusing a later edit before apply. */
  url?: string;
  fromFolderId: string;
  fromFolderName: string;
  toFolderId: string;
  toFolderName: string;
  /** Already in the interface language. The same sentence the report shows. */
  reason: string;
}
