# Axiom Patch Notes

`feat-coursespage` adds tools for managing Canvas coursework, planning grades, and customizing the dashboard. This comparison covers the committed branch tips `dev` (`94200dd`) and `feat-coursespage` (`bf0407e`).

## Dashboard

- **Projected GPA** estimates semester and cumulative GPA from current Canvas grades, course credit hours, and prior transcript totals. Try different letter grades to see how they affect the projection.
- **Recently Submitted** shows recent Canvas submissions and any grades available for them.
- **Next Up** highlights an outstanding assignment using your choice of For You, Due date, or Grade weight. You can reorder the dashboard panels and save the layout in your browser.

## Courses and assignments

- **Courses** adds a draggable workload map with bubbles sized by credit hours. Select a course to see its current Canvas grade and upcoming work. You can edit credit hours and hide courses from the map.
- **Assignments** adds search by title or course, course filters, and views for prioritized work, deadlines, grade weight, the full semester, and My Focus List. Save assignments to your focus list, dismiss items from your queue, and restore them later.
- Assignment cards use Canvas availability and due dates, including student-specific extensions. Report how long an assignment took to contribute to its median time estimate. On supported courses, enter a what-if score to see the projected course grade and percentage-point change.

## Grade Outlook

- Set a target course grade and see your estimated chance of reaching it across 4,000 simulations. The forecast uses past scores or a range you enter and shows the distribution of possible grades.
- Try a specific score on an upcoming assignment to see how it changes your odds, then save that assignment to My Focus List.

## Settings and sign-in

- Choose a theme palette, follow your system’s light or dark appearance, and switch between relative and calendar due dates.
- The sidebar shows your Canvas profile. You can disconnect your Canvas session from Settings. Courses, Assignments, and Grade Outlook also support sample data in demo mode.

## API and database

- Five Prisma migrations add storage for course credits, visibility, assignment time reports, focus and dismissal preferences, and prior transcript totals.
- New API routes support course workload, assignment availability and grade impact, Grade Outlook, Canvas profile lookup, and sign-out. The web app proxies API requests through the same origin for local and LAN development.

## Changes only on dev

- `dev` removes a leftover API key from the README, returns generic failure messages from assignment endpoints, and propagates assignment persistence failures. It adds regression tests for assignment errors, persistence, and synchronization, plus README and design review updates.

## Local Mocksite fix

- The current working copy sends **Try Mocksite** to `/site/dashboard`. The committed feature branch still sends it to `/mocksite`.
