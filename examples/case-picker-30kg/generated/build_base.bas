' Generated SolidWorks VBA macro for "case-picker-30kg-v2" (dimensions mm).
' Status: generated, fires on Windows with SolidWorks. Tools > Macro > Run.
Dim swApp As Object, swModel As Object
Sub main()
    Set swApp = Application.SldWorks
    Set swModel = swApp.NewDocument("", 0, 0, 0)
    swModel.SketchManager.InsertSketch True
    swModel.SketchManager.CreateCornerRectangle -1400/2000, -900/2000, 0, 1400/2000, 900/2000, 0
    swModel.SketchManager.InsertSketch True
    swModel.FeatureManager.FeatureExtrusion2 True, False, False, 0, 0, 450/1000, 0, _
        False, False, False, False, 0, 0, False, False, False, False, True, True, True, 0, 0, False
    MsgBox "Base 1400 x 900 x 450 mm created for case-picker-30kg-v2; payload 30 kg"
End Sub
