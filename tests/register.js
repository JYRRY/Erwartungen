// يوجّه "sdk" و"sdk/db" إلى المحاكي المحلي
import { registerHooks } from 'node:module';

const fake = new URL('./fake-sdk.js', import.meta.url).href;
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === 'sdk' || specifier.startsWith('sdk/') ? { url: fake, shortCircuit: true } : next(specifier, context),
});
