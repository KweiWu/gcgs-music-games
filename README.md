
# GCS Arcade Ranking

基于 Next.js 和 Supabase 的校园音游排名网站，项目名称为 **CAMPUS ARCADE**。

目前支持：

- maimai DX
- CHUNITHM

网站面向校内学生，提供成绩提交、人工审核、学籍认证和公开排行榜。

## 核心功能

### 1. 用户与个人资料

- 学生可以注册、登录和编辑昵称。
- 个人资料保存在 `public.profiles`。
- 每个账号通过 `user_id` 关联 Supabase Auth 用户。
- 支持上传个人头像，头像保存在公开的 Supabase Storage bucket `avatars` 中。
- 头像文件路径为 `{user_id}/avatar.webp`。
- 学生可以查看自己的邮箱、班级、所属学部、账号状态和学籍认证状态。
- 班级信息默认不公开。

当前 `profiles` 主要字段：

- `user_id`
- `display_name`
- `class_name`
- `academic_program`
- `account_status`
- `student_verification_status`
- `created_at`
- `updated_at`

账号状态：

- `active`
- `disabled`

学籍认证状态：

- `pending`
- `verified`
- `rejected`

### 2. 学籍人工认证

学校没有校内邮箱，因此采用人工学籍认证机制。

基本流程：

1. 学生登录后进入个人资料页面。
2. 打开学籍认证申请页面。
3. 提交学籍证明材料和申请信息。
4. 证明材料保存在独立的私有 Supabase Storage bucket 中。
5. 管理员进入 `/admin/verifications` 查看申请。
6. 管理员通过或驳回申请，驳回时填写原因。
7. 审核通过后，数据库更新对应用户的 `student_verification_status` 和确认的班级信息。

相关数据库表：

- `student_verification_requests`
- `profiles`

学籍认证状态由数据库维护，不由学生自行修改。

### 3. 成绩提交与人工审核

学生可以提交 maimai DX 或 CHUNITHM 成绩。

成绩提交后进入待审核状态。

管理员或审核员可以在：

`/admin/submissions`

查看成绩申请并进行审核。

成绩审核状态：

- `pending`
- `approved`
- `rejected`

成绩截图保存在私有 Storage bucket `private-submissions` 中。

成绩审核和学籍认证是两个独立流程：

- 学籍认证通过不代表成绩自动通过。
- 成绩审核通过不代表学籍认证通过。
- 两种审核分别记录审核人员、审核时间和审核结果。

相关数据库表：

- `score_submissions`
- `leaderboard_entries`

成绩审核通过后，系统将成绩写入排行榜数据。

### 4. 公开排行榜

排行榜页面：

- `/ranking/maimai`
- `/ranking/chunithm`

公开排行榜只展示满足以下条件的学生成绩：

1. 学生学籍认证状态为 `verified`。
2. 账号状态为 `active`。
3. 学生已经填写班级。
4. 对应成绩已经通过人工审核。

排行榜按 Rating 从高到低排列。

班级信息默认隐藏，不会因为学籍认证通过而自动公开。

成绩审核、学籍认证和排行榜公开资格分别管理，不能相互替代。

### 5. 管理员与审核员

系统通过 `public.user_roles` 管理工作人员权限。

当前角色：

- `admin`：管理员。
- `reviewer`：审核员。

角色类型使用数据库枚举 `staff_role`。

普通学生不能自行授予管理员或审核员权限，也不能自行修改学籍认证结果。

管理功能包括：

- 学籍认证申请审核。
- 成绩提交审核。
- 维护用户账号及审核权限。

## 技术架构

- Next.js
- React
- TypeScript
- Supabase
  - Authentication
  - PostgreSQL
  - Row Level Security（RLS）
  - Storage
- Tailwind CSS

## Supabase 配置

项目使用以下环境变量：

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SECRET_KEY=
CAMPUS_QUESTION_ANSWERS=
```

说明：

- `NEXT_PUBLIC_SUPABASE_URL`：Supabase 项目 URL。
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`：浏览器端使用的 Publishable Key。
- `SUPABASE_SECRET_KEY`：仅服务端使用，不得暴露给浏览器。
- `CAMPUS_QUESTION_ANSWERS`：现有注册校园问题答案配置。

禁止将服务端 Secret Key 放入任何 `NEXT_PUBLIC_` 环境变量。

不要将 `.env.local` 提交到 Git。

## 数据库结构

当前主要业务表：

| 表名 | 用途 |
|---|---|
| `profiles` | 用户个人资料、班级和认证状态 |
| `user_roles` | 管理员与审核员权限 |
| `student_verification_requests` | 学籍认证申请 |
| `score_submissions` | 成绩提交及审核记录 |
| `leaderboard_entries` | 已审核成绩的排行榜数据 |

主要枚举：

- `account_status`：`active`、`disabled`
- `verification_status`：`pending`、`verified`、`rejected`
- `review_status`：`pending`、`approved`、`rejected`
- `staff_role`：`admin`、`reviewer`
- `game_code`：`maimai_dx`、`chunithm`

数据库访问必须遵守现有 RLS 策略。

不要直接删除或修改已经执行过的数据库 migration。

项目中部分早期 migration 和 verification SQL 文件属于旧数据库结构，不能直接作为当前数据库的初始化步骤。修改数据库前，应先确认当前实际 schema 和迁移状态。

## 管理员初始化

首次设置管理员时：

1. 先通过网站注册管理员账号。
2. 在 Supabase Dashboard 中找到该账号的 Auth User UUID。
3. 在 SQL Editor 中执行：

```sql
insert into public.user_roles (user_id, role)
values ('<用户 UUID>'::uuid, 'admin'::public.staff_role);
```

如果该用户已经存在于 `user_roles`，请先检查现有角色记录，不要重复插入。

审核员角色为：

```sql
' reviewer '::public.staff_role
```

使用时应去掉两侧空格，即：

```sql
'reviewer'::public.staff_role
```

## 本地运行

安装依赖：

```bash
npm install
```

启动开发服务器：

```bash
npm run dev
```

默认访问：

`http://localhost:3000`

## 代码检查

运行 ESLint：

```bash
npm run lint
```

运行生产构建：

```bash
npm run build
```

## 安全注意事项

- 不要公开 Supabase Secret Key。
- 学籍证明材料必须保存在私有 Storage bucket。
- 个人头像使用独立的 `avatars` bucket。
- 用户只能管理自己的头像。
- 学生不能自行修改学籍认证结果。
- 学生不能自行修改审核状态。
- 管理员与审核员权限由 `user_roles` 管理。
- 所有涉及用户数据的数据库表必须遵守 RLS。
- 不要将学生证明材料或个人敏感信息放入公开排行榜。

