// Generated FeatureScript for "case-picker-30kg-v2" - paste into a Feature Studio.
// Status: generated, not yet fired against a live Onshape document.
FeatureScript 2856;
import(path : "onshape/std/geometry.fs", version : "2856.0");
annotation { "Feature Type Name" : "Warehouse robot base" }
export const robotBase = defineFeature(function(context is Context, id is Id, definition is map)
    precondition
    {
        annotation { "Name" : "Length" }
        isLength(definition.length, { (meter) : [1.4 * meter] } as LengthBoundSpec);
        annotation { "Name" : "Width" }
        isLength(definition.width, { (meter) : [0.9 * meter] } as LengthBoundSpec);
        annotation { "Name" : "Height" }
        isLength(definition.height, { (meter) : [0.45 * meter] } as LengthBoundSpec);
    }
    {
        const sketch = newSketch(context, id + "sketch", { "sketchPlane" : qCreatedBy(makeId("Top"), EntityType.FACE) });
        skRectangle(sketch, "rect", {
            "firstCorner" : vector(-definition.length / 2, -definition.width / 2),
            "secondCorner" : vector(definition.length / 2, definition.width / 2) });
        skSolve(sketch);
        opExtrude(context, id + "extrude", {
            "entities" : qSketchRegion(id + "sketch"),
            "depth" : definition.height });
    });
