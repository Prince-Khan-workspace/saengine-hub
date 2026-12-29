# SAEngine Hub

The program where an engineer creates, opens and shares projects and, once the suite is split, starts the other programs. It shows how far each part of a project has got and runs the analysis and design steps in order. The other programs are planned to work without it.

> **Status: 0.1.0; no release yet.** The launcher, the project list, New project and the part status work with the Hub's own engine, and the
> status follows what other programs save. The setup can be built with that engine in it, but it has not been installed on a clean computer
> yet. SAEngine Soil is the first program with a setup of its own; every other tile opens today's [SAEngine](https://github.com/Prince-Khan-workspace/saengine)
> at that program's part of the project. The rest moves in as the [plan](https://github.com/Prince-Khan-workspace/saengine/blob/f75a99410f8332e6855b68352e86024010f46715/docs/app-split-plan.md) says.

## Run it

Needs Windows, Node.js 22 or later and, until the Hub has its own engine, SAEngine installed in its usual place (or choose its folder in Settings).

```console
npm install
npm start
```

`npm test` runs the tests. The code is in `src` (the program: finding projects, starting programs, asking the engine) and `ui` (the pages).

- **Starting a program.** The Hub looks for `%LOCALAPPDATA%\Programs\SAEngine <Name>\SAEngine <Name>.exe`. When it is not there, it asks Windows in which folder that program's setup put it (its uninstall entry, by the AppId in `src/apps.js`). An installed program is marked on its tile and is started with the project folder as its argument. A part without a program of its own opens in SAEngine, with the project and the part's file; SAEngine is found the same two ways, or by the folder chosen in Settings. When neither is there, the tile says what is missing. Started programs stay open when the Hub closes.
- **Being started.** `SAEngine Hub.exe <project folder or .saengine file>` shows that project, also when the Hub is open already.
- **Part status and new projects** come from the Hub's own engine in `resources/engine`. A Hub run from source without one uses the engine of the installed SAEngine. The current project's folder is watched, and its status is read again about a second after the last change; the reading itself takes the engine several seconds.
- **Closing.** Closing the window while a new project is being written lets the engine finish it first; a status reading is simply stopped.
- **Updates.** Settings looks for a newer release of this repository. The Hub asks once whether it may also look when it starts. It downloads a setup only on a click, checks its SHA-256, and asks before running it.
- **What it remembers** (projects, theme, folders) is in `%APPDATA%\SAEngine Hub\hub.json`. Uninstalling leaves it there.

Not here yet: Run All, versions and sharing, `.civil` archives and packages.

## Build the setup

```console
npm run pack -- --engine <folder with python\python.exe> --sample <Sample Frame folder>
npm run setup
```

The first builds `dist/SAEngine Hub`, the second `dist/SAEngine-Hub-x64-user-setup-<version>.exe` with its `.sha256`. The setup is for the current user and is not signed, so Windows may warn about it or, with Smart App Control on, refuse it. It closes an open Hub and its engine first. Uninstalling removes the program folder only: projects and `%APPDATA%\SAEngine Hub` stay.

The **CI** workflow runs the tests on every push. Started by hand with **setup** ticked, it also builds the setup, which is kept as a file of the run and is not released. `engine_run` is the id of a run (the long number in its address, `.../actions/runs/<id>`) whose artifact (`hub-engine`, in the repository `engine_repository`) holds `engine/python/python.exe` and `sample/Sample Frame`; without it the setup has no engine, so that Hub opens projects but shows no status and creates none.

## Tabs

| Tab | What is on it |
| --- | --- |
| **Home** | Recent projects from the start page, the project overview with part status, and Run All.  |
| **Projects** | New Project wizard, open folder, sample project, .civil archives, versions and sharing. |
| **All Apps** | The programs grouped as Setup, Modeling, MEP, Analysis and Deliverables. The existing update check and optional component list are to feed into it. |
| **Settings** | Packages, updates, AI data sharing, feedback and diagnostics choices, from the existing pages. |

## What the code already does

These exist in the single app today and move here.

- Shows a start page with new, open, sample and model import actions and the recent projects. ([startEditor.ts](https://github.com/Prince-Khan-workspace/saengine/blob/beta/workbench/src/vs/workbench/contrib/saengineProject/browser/startEditor.ts))
- Creates a grid building with a three-step wizard (project, site and use, grid and storeys); an empty project or a template takes fewer steps. ([newBuildingWizard.ts](https://github.com/Prince-Khan-workspace/saengine/blob/beta/workbench/src/vs/workbench/contrib/saengineProject/browser/newBuildingWizard.ts))
- Lists every part with its status and names the next part that needs attention. ([projectOverviewEditor.ts](https://github.com/Prince-Khan-workspace/saengine/blob/beta/workbench/src/vs/workbench/contrib/saengineProject/browser/projectOverviewEditor.ts))
- Runs the project's steps in order from building model to report and drawings, and does not repeat an analysis whose inputs are unchanged. Drawings are redrawn only if a set was generated before. ([run_all.py](https://github.com/Prince-Khan-workspace/saengine/blob/beta/python/src/saengine/pipeline/run_all.py))
- Runs a batch of checked project edits for the app, command line and assistant; a refused step cancels the edits not yet written. ([run.py](https://github.com/Prince-Khan-workspace/saengine/blob/beta/python/src/saengine/actions/run.py))
- Runs Run All for a project on an office machine and returns the files it wrote. ([server.py](https://github.com/Prince-Khan-workspace/saengine/blob/beta/python/src/saengine/office/server.py))
- Runs design studies: copies of a project with changed parameters, computed one after another and compared. ([studies.py](https://github.com/Prince-Khan-workspace/saengine/blob/beta/python/src/saengine/automation/studies.py))
- Lists, checks, installs and removes design code and template packages. ([codePacksEditor.ts](https://github.com/Prince-Khan-workspace/saengine/blob/beta/workbench/src/vs/workbench/contrib/saengineLibrary/browser/codePacksEditor.ts))
- Checks for a newer release, shows its notes, and downloads the setup and checks its SHA-256 only when the user asks. ([saengineUpdate.contribution.ts](https://github.com/Prince-Khan-workspace/saengine/blob/beta/workbench/src/vs/workbench/contrib/saengineUpdate/electron-browser/saengineUpdate.contribution.ts))

## Project files

**Edits or publishes**

- The &lt;name>.saengine project manifest and the starting files of a new project
- 12 Automation: visual programs and design studies
- Workflow, issue, team bulletin and dashboard records made with the overview tools; they are saved in 11 Exports today

**Reads, never edits**

| What | From |
| --- | --- |
| Project manifest, part list, versions and share status | [SAEngine Core](https://github.com/Prince-Khan-workspace/saengine-core) |
| Soil report (01 Soil Report/soil-report.json) and its state | [SAEngine Soil](https://github.com/Prince-Khan-workspace/saengine-soil) |
| Project settings (02 Project Settings/project-settings.json) and the design code in use | [SAEngine Codes](https://github.com/Prince-Khan-workspace/saengine-codes) |
| Materials and object types (materials.json, objects.json) | [SAEngine Libraries](https://github.com/Prince-Khan-workspace/saengine-libraries) |
| Floor plan, architecture and loads (05 Floor Plan) | [SAEngine Floor Plan](https://github.com/Prince-Khan-workspace/saengine-floorplan) |
| Building model (06 BIM/bim.json) | [SAEngine 3D BIM](https://github.com/Prince-Khan-workspace/saengine-bim) |
| Analysis results and design check summary (08 FEM/model.results) | [SAEngine FEM](https://github.com/Prince-Khan-workspace/saengine-fem) |
| Foundation design summary (09 Substructure/substructure.results/summary.json) | [SAEngine Substructure](https://github.com/Prince-Khan-workspace/saengine-substructure) |
| MEP check summary (07 MEP/mep.results/summary.json), which also covers plumbing, HVAC, electrical and fire | [SAEngine Coordination](https://github.com/Prince-Khan-workspace/saengine-coordination) |
| Bill of quantities (10 BOQ/boq.json) | [SAEngine BOQ](https://github.com/Prince-Khan-workspace/saengine-boq) |
| Report and drawing set in 11 Exports, with their dates | [SAEngine Drawings](https://github.com/Prince-Khan-workspace/saengine-drawings) |

## The work, in order

1. Divide the request server in python/src/saengine/rpc into one per program; 207 of the Hub's 244 wrong-way imports are there.
2. Change part status to read only published files and summaries, never another program's code. Move the pipeline modules that other programs import into the core: 37 imports run from programs into Hub code, most from FEM and Drawings.
3. Stop the overview tools from saving the settings and objects files, which belong to Codes and Libraries: move those tools or have them ask the owning program.
4. Make one Run All out of the Python and TypeScript versions. It calls today's single app for the steps of programs that have not moved yet, and later each program's own engine; decide what it does when a program is not installed.
5. Move the start page, wizard, overview, versions, sharing, packages and assistant screens here on top of [SAEngine Shell](https://github.com/Prince-Khan-workspace/saengine-shell).
6. Build the new parts from the wireframe: program tiles, detecting installed programs, and starting one with the current project.
7. Give the Hub its own installer, version number and updates, and test it alone and beside Soil.

## Done when

- [ ] The Hub installs, updates and starts with no other program present.
- [ ] It creates a project that Soil can open, and starts Soil with that project.
- [ ] Part status changes when another program saves, without reopening the project.
- [ ] Closing or crashing the Hub leaves the other open programs running.

## What has to be untangled first

244 imports in this program's code reach into another program today.

| With | Imports | Repair |
| --- | ---: | --- |
| [SAEngine FEM](https://github.com/Prince-Khan-workspace/saengine-fem) | 90 | Give FEM its own request handlers (76 of these imports are in rpc), and have Run All ask FEM to derive, analyse and check, then read its published summary. |
| [SAEngine Drawings](https://github.com/Prince-Khan-workspace/saengine-drawings) | 38 | Move the drawing, report and export steps of the pipeline and their handlers to Drawings; have studies and visual programs ask Drawings for an export. |
| [SAEngine Substructure](https://github.com/Prince-Khan-workspace/saengine-substructure) | 27 | Move the foundation handlers to Substructure; read the foundation summary from the project. |
| [SAEngine Soil](https://github.com/Prince-Khan-workspace/saengine-soil) | 26 | Move the soil and site map handlers to Soil; read the report state from the soil report file. |
| [SAEngine BOQ](https://github.com/Prince-Khan-workspace/saengine-boq) | 17 | Move the quantity and cost handlers and the BOQ export to BOQ; studies and status read the published bill. |
| [SAEngine HVAC](https://github.com/Prince-Khan-workspace/saengine-hvac) | 13 | Move the HVAC and environment handlers to HVAC. |
| [SAEngine Coordination](https://github.com/Prince-Khan-workspace/saengine-coordination) | 9 | Move the clash, issue, system, room and MEP fabrication handlers to Coordination. |
| [SAEngine Plumbing](https://github.com/Prince-Khan-workspace/saengine-plumbing) | 9 | Move the plumbing handlers to Plumbing. |
| [SAEngine Electrical](https://github.com/Prince-Khan-workspace/saengine-electrical) | 6 | Move the electrical handlers to Electrical. |
| [SAEngine Fire](https://github.com/Prince-Khan-workspace/saengine-fire) | 6 | Move the fire handlers to Fire; Run All reads the published fire summary. |
| tools | 2 | Take the verification handlers out of the Hub's server and leave them with the verification tool. |
| [SAEngine 3D BIM](https://github.com/Prince-Khan-workspace/saengine-bim) | 1 | Have 3D BIM run the model import and hand the new project back. |

<details>
<summary>Code that moves in</summary>

| Path in the single app | What |
| --- | --- |
| [`python/src/saengine/pipeline`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/python/src/saengine/pipeline) | Part status, validation and Run All; project.py goes to the core, and the drawing, export and design steps go to their programs |
| [`python/src/saengine/actions`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/python/src/saengine/actions) | The runner for project edits and its undo journal; each program takes the actions on its own part |
| [`python/src/saengine/automation`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/python/src/saengine/automation) | Visual programs and design studies |
| [`python/src/saengine/office`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/python/src/saengine/office) | Office analysis server and client |
| [`python/src/saengine/ai`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/python/src/saengine/ai) | Local search of the code pack and manual for the assistant |
| [`python/src/saengine/rpc`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/python/src/saengine/rpc) | Only the Hub's own requests; the rest is divided among the programs |
| [`python/src/saengine/features`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/python/src/saengine/features) | Only the overview_* files: project, parts, tasks, team, activity, dashboard and learning tools |
| [`workbench/src/vs/workbench/contrib/saengineProject`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/workbench/src/vs/workbench/contrib/saengineProject) | Start page, New Project wizard, overview, archive, versions and sharing screens; the common frame and panels go to the shell |
| [`workbench/src/vs/workbench/contrib/saengineFem/electron-browser/runAll.ts`](https://github.com/Prince-Khan-workspace/saengine/blob/beta/workbench/src/vs/workbench/contrib/saengineFem/electron-browser/runAll.ts) | The app's own Run All, which does the same steps as the Python one; it is in the FEM folder today |
| [`workbench/src/vs/workbench/contrib/saengineLibrary/browser/codePacksEditor.ts`](https://github.com/Prince-Khan-workspace/saengine/blob/beta/workbench/src/vs/workbench/contrib/saengineLibrary/browser/codePacksEditor.ts) | The Packages page, with the package index files beside it; the rest of the folder goes to Codes, Libraries, Floor Plan and 3D BIM |
| [`workbench/src/vs/workbench/contrib/saengineAi`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/workbench/src/vs/workbench/contrib/saengineAi) | The assistant's tools, the review of its changes, and the consent to send project data. The plan does not assign this folder; it is placed here because it works through the project edit actions |
| [`workbench/src/vs/workbench/contrib/saengineAutomation`](https://github.com/Prince-Khan-workspace/saengine/tree/beta/workbench/src/vs/workbench/contrib/saengineAutomation) | Graph and studies editors |

</details>

## Not here

- Boreholes and site map: in [SAEngine Soil](https://github.com/Prince-Khan-workspace/saengine-soil)
- Design code, load and hazard settings of a project: in [SAEngine Codes](https://github.com/Prince-Khan-workspace/saengine-codes)
- Analysis, member design and design reinforcement: in [SAEngine FEM](https://github.com/Prince-Khan-workspace/saengine-fem)
- Reports, drawing sheets and exports: in [SAEngine Drawings](https://github.com/Prince-Khan-workspace/saengine-drawings)
- Project store, archive format and version history code: in [SAEngine Core](https://github.com/Prince-Khan-workspace/saengine-core)
- Ribbon, theme, feedback form and installer scripts: in [SAEngine Shell](https://github.com/Prince-Khan-workspace/saengine-shell)

## The suite

| | |
| --- | --- |
| Shared | [Core](https://github.com/Prince-Khan-workspace/saengine-core) · [Shell](https://github.com/Prince-Khan-workspace/saengine-shell) |
| Hub | **Hub** |
| Setup | [Soil](https://github.com/Prince-Khan-workspace/saengine-soil) · [Codes](https://github.com/Prince-Khan-workspace/saengine-codes) · [Libraries](https://github.com/Prince-Khan-workspace/saengine-libraries) |
| Modeling | [Floor Plan](https://github.com/Prince-Khan-workspace/saengine-floorplan) · [3D BIM](https://github.com/Prince-Khan-workspace/saengine-bim) |
| MEP | [Plumbing](https://github.com/Prince-Khan-workspace/saengine-plumbing) · [HVAC](https://github.com/Prince-Khan-workspace/saengine-hvac) · [Electrical](https://github.com/Prince-Khan-workspace/saengine-electrical) · [Fire](https://github.com/Prince-Khan-workspace/saengine-fire) · [Coordination](https://github.com/Prince-Khan-workspace/saengine-coordination) |
| Analysis | [FEM](https://github.com/Prince-Khan-workspace/saengine-fem) · [Substructure](https://github.com/Prince-Khan-workspace/saengine-substructure) |
| Deliverables | [BOQ](https://github.com/Prince-Khan-workspace/saengine-boq) · [Drawings](https://github.com/Prince-Khan-workspace/saengine-drawings) |

The programs install and run separately. They work on the same project folder.

## Licence

AGPL-3.0. See [LICENSE](LICENSE).
