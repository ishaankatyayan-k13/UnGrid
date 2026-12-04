$ErrorActionPreference = 'Stop'
$path = (Resolve-Path "$PSScriptRoot/../samples/Ecommerce-Profit-Model.xlsx").Path
$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false
$excel.AutomationSecurity = 3
try {
  $staging = Join-Path $env:TEMP ('sheetless-base-'+[guid]::NewGuid()+'.xlsx')
  & python -c "import sys,zipfile,re; a=zipfile.ZipFile(sys.argv[1]); b=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED); [b.writestr(n,re.sub(b'<x:f>.*?</x:f>|<x:calculatedColumnFormula>.*?</x:calculatedColumnFormula>',b'',a.read(n)) if n.startswith(('xl/worksheets/sheet','xl/tables/')) else a.read(n)) for n in a.namelist()]; b.close()" $path $staging
  $book = $excel.Workbooks.Open($staging,0,$false)
  $excel.Calculation = -4135
  $spec = Get-Content "$PSScriptRoot/model.json" -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($property in $spec.PSObject.Properties) {
    $ws=$book.Worksheets.Item($property.Name)
    $wasProtected=$ws.ProtectContents
    $ws.Unprotect()
    foreach ($t in $property.Value) {
      $start=if($t.start){[int]$t.start}else{1}
      for($j=0;$j -lt $t.heads.Count;$j++){
        $column=@(foreach($row in $t.rows){,$row[$j]})
        $formulas=@($column | Where-Object {$_ -is [PSCustomObject] -and $_.f})
        if(!$formulas.Count){continue}
        $cell=$ws.Cells.Item(($start+1),($j+1))
        try {
          if($formulas.Count -eq $column.Count -and @($formulas.f | Select-Object -Unique).Count -eq 1){
            $cell.Resize($column.Count,1).Formula = '='+($formulas[0].f -replace '_xlfn\.','')
          }else{
            for($i=0;$i -lt $column.Count;$i++){if($column[$i].f){$ws.Cells.Item(($start+1+$i),($j+1)).Formula = '='+($column[$i].f -replace '_xlfn\.','')}}
          }
        }catch{throw "$($t.name) $($t.heads[$j]) formula $($formulas[0].f) : $_"}
      }
    }
    if($wasProtected){$ws.Protect()}
  }
  $excel.Calculation = -4105
  $excel.CalculateFull()
  $dash = $book.Worksheets.Item('Dashboard')
  $net = $dash.Range('B5').Value2
  if ($net -ne -79452) { throw "Unexpected calculated net profit $net" }
  $orders = $book.Worksheets.Item('Orders').ListObjects.Item('OrdersT')
  $dash.Unprotect()
  if ($orders.ListColumns.Item($orders.ListColumns.Count).Name -ne 'Category') {
    $cat = $orders.ListColumns.Add()
    $cat.Name = 'Category'
    $cat.DataBodyRange.Formula = '=IFERROR(VLOOKUP([@SKU],ProductsT,3,FALSE),"Unmatched")'
  }
  $dash.Range('A56').Value2 = 'Explore contribution by product'
  $dash.Range('A57').Value2 = 'These filters apply to the breakdown below. Refresh the pivot after editing source orders.'
  $cache = $book.PivotCaches().Create(1,'OrdersT')
  $pivot = $cache.CreatePivotTable($dash.Range('A60'),'ExploreProfit')
  $pivot.PivotFields('SKU').Orientation = 1
  $null = $pivot.AddDataField($pivot.PivotFields('Contribution'),'Contribution (INR)',-4157)
  $pos = 320
  foreach ($field in @('Month','Channel','Category')) {
    $sc = $book.SlicerCaches.Add2($pivot,$field)
    $null = $sc.Slicers.Add($dash,[Type]::Missing,"Explore$field",$field,$dash.Range('A60').Top,$pos,145,180)
    $pos += 155
  }
  $dash.Protect('', $true, $true, $true, $false, $false, $false, $false, $false, $false, $false, $false, $false, $true, $false, $true)
  $excel.CalculateFull()
  foreach ($sheet in $book.Worksheets) {
    $errors = $null
    try { $errors = $sheet.UsedRange.SpecialCells(-4123,16) } catch {}
    if ($null -ne $errors) { throw "Formula error on $($sheet.Name) at $($errors.Address())" }
  }
  $book.SaveAs($path,51)
  Write-Output "Excel recalculation verified. Profit $net. Slicer caches $($book.SlicerCaches.Count)."
} finally {
  if ($book) { $book.Close($false) }
  $excel.Quit()
  [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($excel)
}
