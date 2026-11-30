import { expect, test } from "vitest"

import * as publicApi from "./pagopa-ui"

// The class-variance helpers are an implementation detail of the primitive that
// uses them: a consumer styles through `className` and the published variants,
// never by composing a variant string. The barrel keeps the components only.
test("keeps the class-variance helpers out of the public surface", () => {
  for (const helper of [
    "alertVariants",
    "alertContentVariants",
    "badgeVariants",
    "buttonVariants",
    "tabsListVariants",
  ]) {
    expect(publicApi).not.toHaveProperty(helper)
  }

  for (const component of ["Alert", "AlertContent", "Badge", "Button", "TabsList"]) {
    expect(publicApi).toHaveProperty(component)
  }
})
