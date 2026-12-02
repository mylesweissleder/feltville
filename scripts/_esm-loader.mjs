// Tiny resolver for the test scripts: lib modules use Next-style
// extensionless relative imports ("./facesData"), which plain Node
// cannot resolve. This loader retries a failed relative specifier
// with ".js" appended. Used only by scripts/test-faces.mjs via
// module.register; the app itself is bundled by Next as before.
import { existsSync } from "node:fs";

export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.(js|mjs|json)$/.test(specifier)
    ) {
      const url = new URL(`${specifier}.js`, context.parentURL);
      if (existsSync(url)) return { url: url.href, shortCircuit: true };
    }
    throw err;
  }
}
