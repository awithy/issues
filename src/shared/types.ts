export interface IssueStatus { statusId: number; title: string; isComplete: boolean }
export interface ViewFilters { labels: string[]; statusIds: number[]; issueTypes: IssueType[] }
export interface ViewInput { title: string; filters: ViewFilters }
export interface ProjectView extends ViewInput { viewId: number; projectId: number }
export interface Project { projectId: number; title: string; key: string; issueStatuses: IssueStatus[]; views: ProjectView[] }
export interface Attachment { attachmentId: number; filename: string; contentType: string; size: number; createdAt: string }
export interface IssueComment { commentId: number; issueId: number; author: string; body: string; createdAt: string; updatedAt: string }
export interface LinkedIssue { issueId: number; projectId: number; issueKey: string; title: string }
export type IssueType = string;
export const ISSUE_TYPES = ['Bug', 'Issue', 'Task', 'Sub-Task', 'Story'] as const;
export interface Issue {
  issueId: number; projectId: number; issueKey: string; title: string;
  issueType: IssueType; parentIssueId: number | null;
  description: string; notes: string; status: IssueStatus; priority: number; blocked: boolean; labels: string[];
  assignee: string; attachments: Attachment[]; linkedIssues: LinkedIssue[]; createdAt: string; updatedAt: string; resolutionDate: string | null;
}
export interface IssueInput { title: string; issueType?: IssueType; parentIssueId?: number | null; description?: string; notes?: string; statusId?: number; priority?: number; blocked?: boolean; labels?: string[]; assignee?: string; resolutionDate?: string | null }
export interface CreateIssueInput extends IssueInput { issueNumber?: number; createdAt?: string; updatedAt?: string }
export interface UpdateIssueInput extends Partial<IssueInput> { updatedAt?: string }
export interface StatusInput { statusId?: number; title: string; isComplete: boolean }
export const ISSUE_SORT_COLUMNS = ['key', 'type', 'status', 'assignee'] as const;
export type IssueSortColumn = typeof ISSUE_SORT_COLUMNS[number];
export interface IssueSort { sortBy: IssueSortColumn; sortDirection: 'asc' | 'desc' }
export interface IssueFilters extends Partial<IssueSort> { statusId?: number; search?: string; viewId?: number; labels?: string[]; includeSubTasks?: boolean }
export const ISSUE_PAGE_SIZES = [100, 500, 1000] as const;
export type IssuePageSize = typeof ISSUE_PAGE_SIZES[number];
export interface IssuePagination { page: number; pageSize: IssuePageSize }
export interface IssuePage extends IssuePagination { items: Issue[]; total: number; complete: number }
export const ARCHIVE_WEEKS = [1, 2, 4, 8] as const;
export type ArchiveWeeks = typeof ARCHIVE_WEEKS[number];
export interface ArchiveDoneResult { issueKeys: string[] }
export const DEFAULT_STATUSES: StatusInput[] = [
  { title: 'idea', isComplete: false }, { title: 'backlog', isComplete: false },
  { title: 'in design', isComplete: false },
  { title: 'ready', isComplete: false }, { title: 'in progress', isComplete: false },
  { title: 'done', isComplete: true }, { title: 'archived', isComplete: true },
];
