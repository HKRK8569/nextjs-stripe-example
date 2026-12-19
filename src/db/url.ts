const { DATABASE_URL } = process.env;

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required");
}

// Drizzle Kit は Next.js と異なり、.env 内の ${POSTGRES_*} を展開しない。
export const databaseUrl = DATABASE_URL.replace(
  /\$\{(POSTGRES_\w+)\}/g,
  (_, key: string) => {
    const value = process.env[key];
    if (!value) throw new Error(`${key} is required by DATABASE_URL`);
    return value;
  }
);
