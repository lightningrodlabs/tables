// Kept apart from board.ts so code that needs only these enums does not load syn.

export enum ColumnType {
  String,
  Number,
  Date,
  Currency,
  Email,
  URL,
  Label,
  User,
  TableLink,
  WeaveAsset,
  WALEmbed,
}

export enum SumType {
  None,
  Sum,
  Count,
  Average,
  Max,
  Min,
  Median,
  Mode,
  Range,
  StDeviation,
  Variance,
  Percentile,
  Filled,
  Empty,
  Unique,
}
