// Status and plain words for an /api/q answer that isn't the data.

export type ApiFailure = { status: 401 | 403 | 500; message: string };

export function apiFailure(reason: "signed-out" | "forbidden" | "failed"): ApiFailure {
  switch (reason) {
    case "signed-out":
      return { status: 401, message: "You're signed out. Sign in again." };
    case "forbidden":
      return { status: 403, message: "You don't have access to this." };
    case "failed":
      return { status: 500, message: "Couldn't load. Try again." };
  }
}
