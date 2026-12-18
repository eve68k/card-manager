import { basename, dirname, posix } from "node:path";

export const FEATURES: readonly string[] = ["contacts", "events", "card-image", "storage-usage"];

export const SHARED_GROUPS: readonly string[] = ["ui", "forms", "db", "testing"];

export const LEGACY_SOURCES: readonly string[] = [
  "src/avatar.ts",
  "src/card-crop.ts",
  "src/card-image.ts",
  "src/card-ocr-client.ts",
  "src/card-ocr-failure.ts",
  "src/card-ocr.ts",
  "src/card-photo.ts",
  "src/components/AttachedCardImage.tsx",
  "src/components/BackLink.tsx",
  "src/components/CardCropEditor.tsx",
  "src/components/CardImageField.tsx",
  "src/components/CardOcrPanel.tsx",
  "src/components/ConfirmDeleteButton.tsx",
  "src/components/ContactFields.tsx",
  "src/components/ContactList.tsx",
  "src/components/Dialog.tsx",
  "src/components/EventFields.tsx",
  "src/components/PageLoading.tsx",
  "src/components/PendingButton.tsx",
  "src/components/R2UsageIndicator.tsx",
  "src/components/SocialAvatar.tsx",
  "src/draft-form.tsx",
  "src/event-dates.ts",
  "src/format.ts",
  "src/navigation.ts",
  "src/pending.ts",
  "src/r2-usage-check.ts",
  "src/r2-usage-store.ts",
  "src/r2-usage.ts",
  "src/repository/chunk.ts",
  "src/repository/contacts.ts",
  "src/repository/events.ts",
  "src/repository/index.ts",
  "src/repository/sql.ts",
  "src/schemas.ts",
  "src/social.ts",
  "src/tags.ts",
];

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/;
const SOURCE_EXTENSIONS = [".ts", ".tsx"];

function stem(file: string): string {
  return basename(file).replace(/\.[^.]+$/, "");
}

function pagesProblems(file: string): string[] {
  const directories = file.split("/").slice(1, -1);
  if (TEST_FILE.test(file))
    return [
      `${file}: pages/ に置いたテストは Void がページとして扱います。tests/ か、テストする部品の隣に置いてください。`,
    ];
  if (directories.some((directory) => directory.startsWith("_") && directory !== "_layouts"))
    return [
      `${file}: pages/ の _ で始まるディレクトリは Void が読み飛ばします。部品や処理は src/features か src/shared に置いてください。`,
    ];
  if (file.endsWith(".ts") && !file.endsWith(".server.ts"))
    return [
      `${file}: pages/ の .ts は .server.ts だけにしてください。共通の処理は src/features か src/shared に置いてください。`,
    ];
  return [];
}

function featureProblems(file: string, files: ReadonlySet<string>): string[] {
  const [, , feature, ...rest] = file.split("/");
  if (feature === undefined || rest.length === 0)
    return [
      `${file}: src/features の直下にはファイルを置かず、機能ごとのディレクトリに入れてください。`,
    ];
  const problems: string[] = [];
  if (!FEATURES.includes(feature))
    problems.push(
      `${file}: 機能 ${feature} は lint/structure.ts の FEATURES にありません。機能を増やすなら FEATURES に足してください。`,
    );
  if (!files.has(`src/features/${feature}/index.ts`))
    problems.push(
      `${file}: 機能 ${feature} に入口の src/features/${feature}/index.ts がありません。外から使うものはここから export してください。`,
    );
  return problems;
}

function sharedProblems(file: string): string[] {
  const [, , group, ...rest] = file.split("/");
  if (group === undefined || rest.length === 0 || SHARED_GROUPS.includes(group)) return [];
  return [
    `${file}: src/shared の下のディレクトリは ${SHARED_GROUPS.join(", ")} のどれかにしてください。`,
  ];
}

function colocationProblems(file: string, files: ReadonlySet<string>): string[] {
  const name = stem(file).replace(/\.(test|spec)$/, "");
  const directory = dirname(file);
  const problems: string[] = [];
  if (file.endsWith(".tsx") && COMPONENT_NAME.test(name) && basename(directory) !== name)
    problems.push(
      `${file}: 部品は ${posix.join(directory, name, `${name}.tsx`)} のように、同じ名前のディレクトリに置いてください。テストや専用のフックも同じディレクトリに置きます。`,
    );
  if (
    TEST_FILE.test(file) &&
    !SOURCE_EXTENSIONS.some((extension) => files.has(posix.join(directory, `${name}${extension}`)))
  )
    problems.push(
      `${file}: テストは対象と同じディレクトリに、対象と同じ名前 (${name}.ts か ${name}.tsx) で置いてください。`,
    );
  return problems;
}

export function structureProblems(trackedFiles: readonly string[]): string[] {
  const files = new Set(trackedFiles);
  const legacy = new Set(LEGACY_SOURCES);
  const problems: string[] = [];
  for (const file of trackedFiles) {
    if (file.startsWith("pages/")) problems.push(...pagesProblems(file));
    if (!file.startsWith("src/")) continue;
    if (file.startsWith("src/features/")) {
      problems.push(...featureProblems(file, files), ...colocationProblems(file, files));
    } else if (file.startsWith("src/shared/")) {
      problems.push(...sharedProblems(file), ...colocationProblems(file, files));
    } else if (!legacy.has(file)) {
      problems.push(
        `${file}: src/ の下には features/ と shared/ だけを置きます。機能のものは src/features/<機能>/ に、機能をまたぐものは src/shared/ に置いてください。`,
      );
    }
  }
  for (const file of LEGACY_SOURCES) {
    if (!files.has(file))
      problems.push(
        `${file}: 移動または削除したファイルは lint/structure.ts の LEGACY_SOURCES から消してください。`,
      );
  }
  return problems;
}
