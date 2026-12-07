#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${ASDF_DIR:-}" && -d "${HOME}/.asdf" ]]; then
  export ASDF_DIR="${HOME}/.asdf"
fi
if [[ -z "${ASDF_DATA_DIR:-}" && -d "${HOME}/.asdf_data" ]]; then
  export ASDF_DATA_DIR="${HOME}/.asdf_data"
fi
if [[ -n "${ASDF_DIR:-}" && -f "${ASDF_DIR}/asdf.sh" ]]; then
  # shellcheck disable=SC1090
  source "${ASDF_DIR}/asdf.sh"
fi

resolve_node() {
  if [[ -n "${ORTO_NODE:-}" && -x "${ORTO_NODE}" ]]; then
    printf '%s\n' "${ORTO_NODE}"
    return 0
  fi

  if command -v asdf >/dev/null 2>&1; then
    local asdf_node
    asdf_node="$(asdf which node 2>/dev/null || true)"
    if [[ -n "${asdf_node}" && -x "${asdf_node}" ]]; then
      printf '%s\n' "${asdf_node}"
      return 0
    fi
  fi

  local newest="" candidate
  if [[ -d "${HOME}/.asdf_data/installs/nodejs" ]]; then
    while IFS= read -r candidate; do
      if [[ -x "${candidate}" ]]; then
        newest="${candidate}"
        break
      fi
    done < <(ls -1d "${HOME}/.asdf_data/installs/nodejs"/*/bin/node 2>/dev/null | sort -V -r)
  fi
  if [[ -n "${newest}" ]]; then
    printf '%s\n' "${newest}"
    return 0
  fi

  for candidate in /opt/homebrew/bin/node /usr/local/bin/node; do
    if [[ -x "${candidate}" ]]; then
      printf '%s\n' "${candidate}"
      return 0
    fi
  done

  local path_node
  path_node="$(command -v node 2>/dev/null || true)"
  if [[ -n "${path_node}" && -x "${path_node}" ]]; then
    case "${path_node}" in
      */shims/node)
        ;;
      *)
        printf '%s\n' "${path_node}"
        return 0
        ;;
    esac
  fi

  return 1
}

resolve_proxy() {
  local node_bin="$1"
  local node_prefix candidate
  node_prefix="$(cd "$(dirname "${node_bin}")/.." && pwd)"

  for candidate in \
    "${node_prefix}/lib/node_modules/mcp-remote/dist/proxy.js" \
    /opt/homebrew/lib/node_modules/mcp-remote/dist/proxy.js \
    /usr/local/lib/node_modules/mcp-remote/dist/proxy.js \
    "${HOME}/.npm-global/lib/node_modules/mcp-remote/dist/proxy.js"; do
    if [[ -f "${candidate}" ]]; then
      printf '%s\n' "${candidate}"
      return 0
    fi
  done
  return 1
}

ensure_header_file() {
  local header_file="$1"
  if [[ -f "${header_file}" ]]; then
    return 0
  fi

  if [[ -n "${ORTO_HINDSIGHT_API_KEY:-}" ]]; then
    umask 077
    printf 'Authorization: Bearer %s\n' "${ORTO_HINDSIGHT_API_KEY}" > "${header_file}"
    chmod 600 "${header_file}"
    return 0
  fi

  if [[ -f "${HOME}/.orto/hindsight-api-key" ]]; then
    umask 077
    printf 'Authorization: Bearer %s\n' "$(tr -d '\n' < "${HOME}/.orto/hindsight-api-key")" > "${header_file}"
    chmod 600 "${header_file}"
    return 0
  fi

  echo "hindsight-mcp-bridge: missing ${header_file} (and ORTO_HINDSIGHT_API_KEY)." >&2
  echo "Create it with:" >&2
  echo "  mkdir -p ~/.orto && printf 'Authorization: Bearer %s\\n' \"\$ORTO_HINDSIGHT_API_KEY\" > ~/.orto/hindsight-mcp-headers && chmod 600 ~/.orto/hindsight-mcp-headers" >&2
  return 1
}

NODE_BIN="$(resolve_node)" || {
  echo "hindsight-mcp-bridge: could not find a real node binary (asdf shim-only paths are not enough in Grok Build)." >&2
  echo "Install Node, or set ORTO_NODE to an absolute node path." >&2
  exit 1
}

PROXY="$(resolve_proxy "${NODE_BIN}")" || {
  echo "hindsight-mcp-bridge: mcp-remote not found next to ${NODE_BIN}." >&2
  echo "Install with: npm install -g mcp-remote" >&2
  exit 1
}

HEADER_FILE="${ORTO_HINDSIGHT_MCP_HEADERS:-${HOME}/.orto/hindsight-mcp-headers}"
mkdir -p "$(dirname "${HEADER_FILE}")"
ensure_header_file "${HEADER_FILE}" || exit 1

if ! grep -Eq '^Authorization: Bearer [^[:space:]]+' "${HEADER_FILE}"; then
  echo "hindsight-mcp-bridge: ${HEADER_FILE} does not contain a non-empty Bearer token" >&2
  exit 1
fi

if [[ $# -lt 1 ]]; then
  echo "hindsight-mcp-bridge: usage: hindsight-mcp-bridge <mcp-url> [extra mcp-remote args...]" >&2
  exit 1
fi

echo "hindsight-mcp-bridge: using node $(${NODE_BIN} -v) at ${NODE_BIN}" >&2
echo "hindsight-mcp-bridge: using proxy ${PROXY}" >&2
echo "hindsight-mcp-bridge: using header-file ${HEADER_FILE}" >&2

exec "${NODE_BIN}" "${PROXY}" "$@" --transport http-only --header-file "${HEADER_FILE}"
