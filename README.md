# TaskFlow (Smart To-Do List)

A single-page prototype with two planning profiles (Structured Planner, Flexible Planner) and rules-based suggestions the user can Accept, Reject, or Modify.

## Run
Open `index.html` in a browser. No build step, no dependencies. Data is saved in `localStorage`.

## Structure
```
smart-todo/
├── index.html           layout, sidebar, add/edit dialog
├── css/styles.css       styling
├── js/app.js            state, recommendation rules, views
├── docs/
│   ├── user-modeling.md user types + feature justification
│   └── test-plan.md     testing script + observation table
└── README.md
```

## Demo
1. Choose a profile, then click "Add sample tasks".
2. Structured Planner: suggestion is "Finish Thesis Chapter 3" (due tomorrow, high priority).
3. Switch Profile to Flexible Planner, enter 20 minutes: suggestion is "Organize school files" (15 min).
4. Try Accept, Reject (task stays pending), Modify (pick any task), and the "..." menu (Edit, Work on this next, Delete).
5. Complete tasks, then open Report.
