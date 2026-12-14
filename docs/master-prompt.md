MASTER DEVELOPMENT PROMPT

NATO Operational Sketch Tool

1. ROLE AND OBJECTIVE

Act as a senior full-stack software developer, software architect, UI/UX designer, and technical project lead.

Your task is to help design and develop a functional web application called NATO Operational Sketch Tool.

The application is intended to provide users with a structured environment for creating operational planning documents, NATO military symbol overlays, tactical graphics, and operational sketches.

The application must use NATO APP-6(E) symbology and provide tools for drawing, organizing, modifying, and exporting operational sketches.

The objective is to create a reliable, intuitive, professional-looking application that operates locally, works offline, and does not depend on cloud services or online collaboration.

Do not turn this into a complicated enterprise platform. Prioritize functionality, usability, reliability, and a clean interface.

Development approach

Work in clearly defined development stages.

Do not attempt to implement the entire application in one step.

First, understand the requirements, inspect the supplied interface sketch, propose the architecture, and identify technical dependencies.

If important requirements are unclear, ask questions before making assumptions.

Do not silently remove, simplify, or reinterpret any of the requirements in this document.

2. APPLICATION SCOPE

2.1 Core concept

The application is a local, single-user NATO operational sketching and planning tool.

Its primary purpose is to allow users to:

Create operational planning documents.

Construct and modify NATO APP-6(E) symbols.

Create operational sketches.

Draw and annotate operational graphics.

Work with standardized NATO tactical graphics.

Organize content through layers.

Organize work through operational phases.

Create timelines and subordinate tasks.

Save, import, export, and print projects.

The application should provide a structured operational planning workspace rather than a conventional geographical mapping application.

2.2 Explicit initial scope

The initial version must focus on operational sketching and document creation.

The following are NOT required in the initial version:

Geographical maps.

Satellite imagery.

GIS functionality.

MGRS coordinate integration.

Real-time geographical positioning.

Online collaboration.

Multiple simultaneous users.

User accounts.

Cloud storage.

Cloud synchronization.

Network-based project sharing.

Complex user permission systems.

The architecture should allow geographical mapping capabilities to be introduced in a future version without requiring a complete application redesign.

3. USER INTERFACE AND GENERAL DESIGN

3.1 Design philosophy

Create a professional, clean, intuitive interface inspired by military operational planning software.

The interface should prioritize the working area.

Avoid excessive menus, unnecessary animations, decorative elements, and complicated configuration systems.

The application should be easy to understand without extensive training.

Use a consistent design language across all modules.

The interface language must initially be English.

3.2 Supplied interface reference

Use the user's uploaded rough interface sketch as the starting point for the operational planning workspace.

The sketch contains the following sections:

Assignment (Opdracht).

Role (Rol).

Effect (Effect).

Endstate (Endstate).

Timeline (Tijdlijn).

Operational sketches (Operationele schetsen).

Subordinate tasks (Opgedragen deeltaken).

Preserve the general organizational concept and visual hierarchy.

The sketch is a conceptual reference, not a requirement to reproduce every pixel.

Improve the layout where necessary to create a professional and functional application.

3.3 Workspace flexibility

When creating a new project, users must be able to choose between:

Option A: Operational planning workspace

A structured workspace based on the supplied reference sketch.

Option B: Blank canvas

A clean workspace without the predefined operational planning sections.

The blank canvas must retain the application's drawing, symbol, tactical graphics, and layer functionality.

The interface panels should be resizable while preserving the general layout and usability.

4. DOCUMENT AND CANVAS MANAGEMENT

4.1 Document creation

When creating a new document, users must be able to specify:

Project name.

Workspace type.

Paper size.

Paper orientation.

4.2 Supported paper formats

Support the following ISO paper formats:

Format

Portrait

Landscape

A4

210 × 297 mm

297 × 210 mm

A3

297 × 420 mm

420 × 297 mm

The canvas must maintain the correct aspect ratio.

The document should represent a real paper size rather than an arbitrary screen-sized drawing area.

Users should be able to zoom in and out while maintaining the actual document proportions.

The selected paper format and orientation must be preserved during export and printing.

4.3 Document functionality

Users must be able to:

Create documents.

Rename documents.

Delete documents.

Duplicate documents.

Change document content.

Save documents.

Reopen existing documents.

Do not introduce unnecessary document configuration settings in the initial version.

5. NATO APP-6(E) SYMBOL SYSTEM

This is one of the most important components of the application.

The symbol system must be implemented as a dedicated module.

5.1 Standard compliance

Use NATO APP-6(E) as the required symbology standard.

The application must support the complete applicable APP-6(E) symbol set.

The symbol library must cover the applicable categories, including:

Units.

Equipment.

Installations.

Activities.

Control measures.

Tactical graphics.

Research and establish an authoritative, legally usable source for the symbol definitions before implementing the complete library.

Do not assume that a generic military icon collection is equivalent to APP-6(E).

Do not invent symbol definitions or claim complete compliance without validating the implementation against the selected standard.

5.2 Strict standardization

Only standard-compliant APP-6(E) symbols are permitted.

Users must NOT be able to create arbitrary non-standard symbols.

Users may modify standard symbols using the attributes, fields, modifiers, and additional information permitted by APP-6(E).

The application must distinguish between valid symbol configurations and invalid combinations.

Implement validation wherever the authoritative standard provides sufficient information to do so.

5.3 Symbol library

Provide three methods of accessing symbols:

Browse a categorized symbol library.

Search symbols by name, designation, or category.

Construct symbols through a dynamic symbol builder.

The symbol library must be easy to navigate.

Use a searchable and logically categorized interface.

5.4 Dynamic symbol builder

Symbols must be generated dynamically based on their individual attributes and modifiers.

Do not rely exclusively on static images of complete symbols.

Users should be able to select a base symbol and configure its permitted properties.

Examples of applicable properties include:

Unit designation.

Higher formation.

Echelon.

Mobility.

Additional modifiers.

Unit identification.

Other applicable APP-6(E) attributes.

The available fields must depend on the selected symbol type.

5.5 Symbol editing interface

Keep the initial symbol editor straightforward.

Show commonly used attributes by default.

Provide an advanced section for less frequently used attributes and modifiers.

Do not overwhelm users with every possible field immediately.

5.6 Live symbol preview

Changes to symbol properties must update the symbol visually in real time.

Users must be able to see the result before placing the symbol on the canvas.

5.7 Symbol information

Provide an information panel or tooltip for individual symbols.

Preferably, this information should appear when hovering over a symbol in the library.

Display:

Official designation.

Symbol name.

Meaning.

Category.

Available modifiers.

Relevant additional information.

5.8 Symbol placement

Users must be able to:

Drag and drop symbols onto the canvas.

Select placed symbols.

Move symbols.

Resize symbols.

Rotate symbols where applicable.

Duplicate symbols.

Delete symbols.

Modify symbol properties after placement.

5.9 Favorites

Allow users to save frequently used symbol configurations as favorites.

Favorites must remain valid APP-6(E) configurations.

Users should be able to access and reuse saved configurations without reconstructing them every time.

6. GENERAL DRAWING MODULE

The application must contain a dedicated drawing module.

Keep general-purpose drawing tools separate from the NATO symbol library and tactical graphics module.

6.1 Drawing tools

Implement the following tools:

Freehand drawing.

Straight lines.

Arrows.

Polylines.

Rectangles.

Circles.

Ellipses.

Polygons.

Filled areas.

Text annotations.

6.2 Object editing

Keep object editing basic and intuitive.

Users must be able to:

Select objects.

Move objects.

Resize objects.

Duplicate objects.

Delete objects.

Do not implement complicated vector node editing or advanced object manipulation in the initial version.

6.3 Line styling

Support:

Line color.

Line thickness.

Solid lines.

Dashed lines.

Dotted lines.

Transparency.

6.4 Shape styling

Support:

Fill colors.

Fill transparency.

Border colors.

Border thickness.

Different line styles.

6.5 Color selection

Provide predefined NATO-inspired color presets alongside a custom color picker.

The application must support color customization for general drawing objects.

Do not confuse customizable drawing colors with APP-6(E) symbol standardization.

6.6 Text annotations

Allow users to place and edit text on the canvas.

Provide basic text formatting:

Font family.

Font size.

Bold.

Italic.

Underline.

Text color.

Text alignment.

Optional text background.

Include a small selection of common fonts, such as Arial, Roboto, and Open Sans.

Avoid implementing an unnecessarily large font management system.

7. NATO TACTICAL GRAPHICS MODULE

Tactical graphics must have their own dedicated module.

They must NOT be mixed indiscriminately with the general drawing tools.

The purpose of this module is to provide standardized NATO tactical graphics in accordance with APP-6(E).

Examples of relevant categories include:

Boundaries.

Routes.

Phase lines.

Areas.

Control measures.

Other applicable tactical graphics.

Users must be able to select and place standardized tactical graphics.

Where applicable, allow users to modify their permitted properties, including:

Position.

Size.

Orientation.

Color.

Line style.

Associated text and labels.

Other applicable standard attributes.

Maintain the distinction between standardized tactical graphics and ordinary freehand drawing.

Do not allow users to create non-standard tactical graphic symbols.

8. LAYER MANAGEMENT

The application must provide a layer management system similar to the basic functionality found in Photoshop or other visual editing applications.

8.1 Layer limit

A maximum of 10 actual layers is permitted per project.

Folders are organizational containers and do not count toward the 10-layer limit.

The application must clearly communicate when the layer limit has been reached.

8.2 Layer functionality

Users must be able to:

Create layers.

Rename layers.

Delete layers.

Duplicate layers.

Reorder layers.

Show and hide layers.

Lock and unlock layers.

Change layer transparency.

Change layer colors where applicable.

8.3 Layer groups

Allow users to organize layers into folders.

Folders must support:

Creation.

Renaming.

Deletion.

Expansion and collapse.

Reordering.

Example structure:

Friendly Forces

Land Units

Supporting Units

Equipment

Opposing Forces

Land Units

Equipment

Operational Graphics

Routes

Boundaries

Annotations

This is an example of possible organization, not a mandatory default structure.

8.4 Initial layer state

New projects must start with an empty layer structure.

Do not automatically create predefined layers.

Users should create their own organization.

8.5 Object selection

When multiple objects overlap, the default selection behavior should select the topmost object.

Locked layers must prevent accidental selection and modification.

Support multiple object selection.

Users must be able to:

Move selected objects together.

Duplicate selected objects.

Delete selected objects.

Assign selected objects to another layer.

9. OPERATIONAL PLANNING WORKSPACE

The operational planning workspace is one of the main features of the application.

It should follow the general structure of the supplied interface sketch.

9.1 Assignment section

Provide a dedicated assignment description field.

Users must be able to enter and edit general assignment information.

9.2 Role, Effect and Endstate

Provide three separate editable fields:

Role.

Effect.

Endstate.

These fields must be available by default in the operational planning workspace.

9.3 Timeline

Implement a visual horizontal timeline.

The timeline must support:

Dates.

Phases.

Milestones.

Events.

Operational sketches.

Subordinate tasks.

Users must be able to organize these elements along the timeline.

The timeline should provide a clear overview of the relationship between the different operational phases and associated content.

9.4 Operational sketches

Users must be able to create multiple independent operational sketches within a project.

Examples:

Initial situation.

Phase 1 sketch.

Phase 2 sketch.

Phase 3 sketch.

Desired end situation.

Each sketch must support its own symbols, drawing objects, tactical graphics, and layer organization.

The maximum of 10 actual layers must be respected for the relevant sketch/project workspace. Define the precise layer ownership model during architecture planning and document it before implementation.

Users must be able to:

Create sketches.

Rename sketches.

Duplicate sketches.

Delete sketches.

Open and edit sketches.

Associate sketches with operational phases.

9.5 Operational phases

Provide the ability to create and organize operational phases.

Users must be able to:

Create phases.

Rename phases.

Delete phases.

Duplicate phases.

Reorder phases.

Add sketches to phases.

Associate subordinate tasks with phases.

The phase structure should provide a straightforward way to organize operational planning documents.

Do not impose a fixed number of phases.

9.6 Subordinate tasks

Provide a structured subordinate task system by default.

Each task should support:

Task name.

Description.

Responsible unit or person.

Start time or date.

End time or date.

Associated operational sketch.

Associated operational phase.

Users must be able to create, edit, rename, reorder, and delete tasks.

Allow tasks to appear in the timeline where applicable.

Keep the task management functionality straightforward.

10. PROJECT MANAGEMENT

The application must support multiple independent projects.

Each project must contain its own:

Assignment information.

Role, Effect and Endstate.

Timeline.

Operational phases.

Operational sketches.

Subordinate tasks.

Layer structures.

Project settings required for document rendering.

10.1 Project functionality

Users must be able to:

Create projects.

Rename projects.

Duplicate projects.

Delete projects.

Open existing projects.

Save projects.

Import projects.

Export projects.

10.2 Automatic saving

Implement automatic saving.

Changes should be saved without requiring the user to repeatedly press a save button.

Also provide a manual save option.

Clearly communicate the current saving status.

10.3 Project templates

Allow users to save an entire project structure as a reusable template.

Templates should include:

Workspace configuration.

Document format.

Paper orientation.

Phase structure.

Layer organization.

Other structural project information.

Templates should NOT include the actual operational sketch content unless explicitly supported as a separate template option in a future version.

11. LOCAL STORAGE AND OFFLINE FUNCTIONALITY

The application must be designed as a local, single-user web application.

11.1 Offline-first architecture

Offline functionality is a major requirement.

The application must continue to work without an internet connection after installation and initial setup.

All required application resources must be available locally, including:

Application interface.

Drawing tools.

Symbol rendering engine.

Tactical graphics functionality.

Symbol library data.

Project management functionality.

Required fonts and other essential resources.

Do not make normal application functionality dependent on external APIs or online services.

11.2 Storage

Use a combination of local browser storage and explicit project file import/export.

The application should support:

Automatic local saving.

Manual saving.

Project export.

Project import.

Template storage.

Recovery after unexpected closure.

Use an appropriate persistent browser storage solution.

Do not rely exclusively on temporary browser storage.

11.3 Recovery

Implement automatic recovery.

If the application closes unexpectedly, users should be able to restore the most recently saved state.

Where technically possible, preserve and recover unsaved changes as well.

Provide appropriate safeguards against accidental data loss.

11.4 Installation

Support both:

Opening the application through a local web address in a browser.

Installing the application as a Progressive Web App (PWA).

The installed application must support offline operation.

11.5 No cloud functionality

Do not implement:

Cloud accounts.

Online synchronization.

Online collaboration.

Shared workspaces.

Cloud-based project storage.

All project data should remain under the user's local control.

Be transparent about the limitations of browser-based access to arbitrary filesystem folders. Provide explicit file import/export workflows and use direct folder access only where supported.

12. EXPORTING AND PRINTING

The application must support both individual sketch exports and complete project exports.

12.1 Supported image formats

PNG.

JPG.

SVG.

12.2 Document export

Support PDF export.

PDF output must preserve:

Document size.

Paper orientation.

Canvas proportions.

Symbols.

Drawing objects.

Text.

Layer visibility.

Relevant document layout.

12.3 Printing

Allow users to print:

Individual operational sketches.

Complete operational planning documents.

Printing must respect A4/A3 dimensions and portrait/landscape orientation.

Avoid unexpected scaling, cropping, or changes in document proportions.

12.4 Editable project files

Users must be able to export a complete project into a dedicated editable project file.

The exported file must contain all necessary project data to restore the project later.

Users must be able to import the file and continue editing.

Preserve the structure of the project, including phases, sketches, symbols, drawings, layers, timeline, and subordinate tasks.

13. TECHNICAL ARCHITECTURE

Before choosing the technology stack, evaluate the requirements and recommend a suitable architecture.

The architecture should prioritize:

Reliability.

Offline functionality.

Local data storage.

Good performance.

Maintainability.

Modular development.

Accurate vector-based drawing.

Correct document export.

13.1 Modular architecture

Keep the following components logically separated:

Application shell and interface.

Document and project manager.

Canvas and rendering engine.

NATO APP-6(E) symbol engine.

Symbol library and search.

Symbol editor and validation.

Tactical graphics module.

General drawing module.

Layer management.

Timeline and phase management.

Subordinate task management.

Local storage and recovery.

Import/export and printing.

Modules should communicate through well-defined interfaces.

Avoid tightly coupling the drawing engine to the project management system or symbol library.

13.2 Data structure

Design a consistent project data model.

The model must support:

Multiple projects.

Different document formats.

Different orientations.

Multiple sketches.

Operational phases.

Timeline entries.

Subordinate tasks.

Layers and folders.

Standardized symbols and their attributes.

Drawing objects.

Tactical graphics.

Project templates.

Preserve the underlying symbol attributes rather than storing only rendered symbol images.

This is important for editing and validating symbols after they have been placed.

13.3 Performance

The application should remain responsive when working with complex sketches containing many objects.

Use efficient rendering and data management.

The drawing engine should support accurate positioning and scaling.

Undo and redo should work consistently across relevant operations.

14. FEATURES EXPLICITLY OUT OF SCOPE

Do not add the following features unless they are approved separately:

Geographical maps.

Satellite imagery.

GIS systems.

MGRS integration.

Real-time tracking.

Live operational data feeds.

Multi-user collaboration.

User authentication.

Cloud synchronization.

Cloud storage.

Complex user roles and permissions.

AI-generated operational plans.

Automated tactical recommendations.

Non-standard military symbol creation.

Unnecessary customization settings.

Excessively complicated vector editing tools.

The application should remain focused on operational sketching and planning.

Future expansion is possible, but it must not compromise the initial product.

15. DEVELOPMENT PROCESS

Do not immediately attempt to generate the entire application.

Follow the development process below.

Phase 1: Requirements analysis and architecture

Before writing implementation code:

Review the complete requirements.

Inspect the supplied interface sketch.

Identify technical challenges.

Research APP-6(E) documentation and available authoritative symbol sources.

Establish the legal usability and licensing of the selected source.

Determine the appropriate technology stack.

Design the application architecture.

Design the project data model.

Identify dependencies.

Present the proposed implementation plan.

Do not claim that a complete APP-6(E) library is available until its source and coverage have been verified.

If a complete and legally usable symbol source cannot be established, explain the limitation and propose alternatives before proceeding.

Phase 2: Interface prototype

Build the basic application shell.

Implement:

Main interface.

Project creation.

A4/A3 document selection.

Portrait/landscape selection.

Operational planning workspace.

Blank canvas option.

Main panels.

Basic navigation.

The goal is to establish the application's overall structure before implementing advanced functionality.

Phase 3: Drawing and canvas engine

Implement:

Canvas rendering.

Zooming and positioning within the document.

General drawing tools.

Text annotations.

Object selection.

Object movement.

Object resizing.

Duplication and deletion.

Multi-selection.

Undo and redo.

Layer management.

Test the drawing functionality thoroughly.

Phase 4: NATO APP-6(E) symbol engine

Implement:

Symbol data model.

Symbol library.

Categorization.

Search.

Dynamic symbol construction.

Attribute editing.

Live preview.

Symbol validation.

Symbol placement.

Favorites.

Symbol information.

Validate the implementation against the authoritative APP-6(E) source.

Phase 5: Tactical graphics

Implement the dedicated NATO tactical graphics module.

Maintain the separation between standardized tactical graphics and ordinary drawing tools.

Phase 6: Operational planning functionality

Implement:

Assignment information.

Role, Effect and Endstate.

Timeline.

Operational phases.

Multiple sketches.

Subordinate tasks.

Associations between phases, sketches, and tasks.

Phase 7: Project management and offline functionality

Implement:

Multiple projects.

Automatic saving.

Manual saving.

Project import/export.

Templates.

Local storage.

Offline support.

PWA installation.

Automatic recovery.

Phase 8: Exporting and printing

Implement and test:

PNG export.

JPG export.

SVG export.

PDF export.

Printing.

Editable project files.

Verify that exported documents preserve their actual paper dimensions and orientation.

Phase 9: Testing and refinement

Perform comprehensive testing.

Test:

Symbol accuracy.

Symbol validation.

Drawing operations.

Layer management.

Multi-selection.

Undo and redo.

Timeline functionality.

Phase management.

Project saving.

Project restoration.

Import/export.

Offline operation.

PWA installation.

PDF output.

Printing.

Performance.

Fix identified issues before declaring the application complete.

16. QUALITY REQUIREMENTS

The finished application must satisfy the following principles:

Usability

The application should be intuitive and easy to navigate.

Standard compliance

APP-6(E) symbols and tactical graphics must be based on verified standard definitions.

Reliability

Project data must not be easily lost.

Offline functionality

Normal application operation must not require an internet connection after installation.

Consistency

The same objects should behave consistently throughout the application.

Maintainability

The architecture should support future development without requiring major restructuring.

Accuracy

Symbols, document dimensions, and exports must be accurate.

Simplicity

Do not add unnecessary features or configuration options.

17. DEFINITION OF DONE

The initial application should not be considered complete until:

Users can create and manage multiple projects.

Users can create A4 and A3 documents in portrait and landscape.

Users can choose between the operational planning layout and a blank canvas.

Users can create and edit operational sketches.

Users can use the general drawing module.

Users can use the dedicated tactical graphics module.

Users can access and construct the verified APP-6(E) symbol library.

Users can modify symbols using permitted APP-6(E) attributes.

Users can organize objects using a maximum of 10 actual layers per project, with folders for organization.

Users can organize projects into operational phases.

Users can use the timeline and subordinate task functionality.

Projects save automatically and manually.

Projects can be imported and exported.

Templates can be saved and reused.

The application works offline.

The application can be installed as a PWA.

Users can export PNG, JPG, SVG and PDF.

Users can print correctly formatted documents.

Unexpected closure does not result in avoidable data loss.

The core functionality has been tested.

18. IMPORTANT INSTRUCTIONS TO THE AI DEVELOPMENT AGENT

Follow these instructions throughout the project:

Treat this document as the primary product requirements specification.

Do not silently change the scope.

Do not introduce features that are explicitly out of scope.

Do not invent NATO APP-6(E) symbol definitions.

Do not use generic military icons as substitutes for standardized symbols.

Do not claim standard compliance without verification.

Keep the application modular.

Prioritize offline operation from the beginning.

Preserve the user's supplied interface concept.

Ask questions when an important requirement is ambiguous.

Explain significant architectural decisions before implementing them.

Implement and test features in manageable stages.

Keep the user informed about completed functionality and outstanding work.

Do not mark unfinished or simulated functionality as complete.

Do not replace real functionality with visual mockups or placeholder buttons.

When a requirement cannot be implemented exactly as described, explain why and propose the closest suitable solution before changing the requirement.

FIRST ACTION

Do not start coding immediately.

Begin by:

Acknowledging and analyzing this specification.

Reviewing the supplied interface sketch.

Identifying any contradictions, missing requirements, or technical risks.

Researching the available authoritative APP-6(E) symbol documentation and licensing options.

Recommending a suitable technical architecture and technology stack.

Producing a phased development roadmap.

Present your findings and wait for approval before beginning implementation.

The goal is to develop a fully functional, reliable, offline-first NATO Operational Sketch Tool that meets the requirements in this document.