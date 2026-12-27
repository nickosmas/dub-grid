# Sheets with one layout, and a Profile of your own

**Type:** Fix
**Completed:** 2026-12-27

Every sheet in the app now has one layout (owner, 2026-12-26): the title centered, an X at the right, Back at the left on a later step, and its action as a full-width button at the foot with its whole label. Sheets that must be answered (Your privacy, the updated Terms, a two-factor reset) have no X, and yes or no questions stay the phone's own alert.

- Password and Two-factor authentication open as sheets instead of pages. Changing a password asks for the current one first, and every password field can be shown.
- Every row on Profile opens a page, Calendar subscription and Appearance included, and those pages share one look: a drawing, the page's name, a sentence on what it is for, then white cards with no shadow on soft gray (black in dark). The bar names the page only once its own title has scrolled away, and Save shows only with an edit.
- A device's IP address and place moved from its row to its sheet.
- Rows that open a sheet carry no chevron; rows that open a page keep one.
- Profile opens on your own face at the size teammates' faces have, with your name and the organization's details, then Settings.
- A button that can't be pressed yet is a faded version of its own color, never gray, everywhere, sign-in and onboarding included. Only its fill fades (72%), so its label still reads.
- A page that opens on a card leaves a clear step under its title.
- Small titles over cards are gray, and one shows only where the rows need it: over choices, a note, a list of people or requests. Gone are "Sign-in", "Signed in", "Policies", "Categories", "Organization", "Settings", "Personal details", "Work", "Access", "Contact", "Staffing", "Assignments" and "Name". Profile's "Name" row reads "Organization".
- On the closed iPhone Duo a tall sheet keeps its content, and its X, clear of the camera and clock.

The two-factor key is copied with one tap, which adds `expo-clipboard` and needs a new native build.
