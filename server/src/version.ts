import { GIT_SHA_FALLBACK } from "@shuttle/shared";

/** Docker 빌드 시 GIT_SHA 빌드 인자를 ENV로 넘겨 받는다. 로컬 개발에서는 fallback 사용. */
export const GIT_SHA = process.env.GIT_SHA ?? GIT_SHA_FALLBACK;
