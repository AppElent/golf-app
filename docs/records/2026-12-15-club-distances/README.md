---
type: record
kind: verification
description: Read for the APP-1447 small-screen club distance checks against the isolated PR preview.
version: 1.0.0
date: 2026-12-15
---

# Club distances on iPhone SE

[APP-1447](https://linear.app/appelent/issue/APP-1447) · [PR #286](https://github.com/AppElent/golf-app/pull/286) · [Approved study](../../../designs/profile/club-distances_final.md)

Fairway Dev ran on a third-generation iPhone SE simulator at 375 × 667, iOS 27, in Dutch and light appearance. Metro served the working tree at `163dd08` with the subsequent inline validation and editor changes. The test account used the isolated PR backend.

| Action | Observed result |
| --- | --- |
| Save 7i with 150 m carry and 145 m total | [The total stays focused and the error appears above the keyboard](1447-invalid.png). The error moved above the input because the keyboard covered the message below it. The field border was added after capture. |
| Correct total to 162 m and save | [My bag shows both saved distances and the iron illustration](1447-bag.png). Reopening the editor showed 150 m and 162 m. |
| Change total to 164 m while the preview backend is being replaced | [The form retains 164 m and reports that the save failed](1447-offline.png). History reports the lost connection. The blue strip belongs to the development client. |

These captures cover a partial flow. They do not establish that the second save succeeded or that full history rendered on a device.
