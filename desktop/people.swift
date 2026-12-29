// Read one upright preview from stdin. Return independent person masks from
// Vision in tile coordinates. No photograph or detection data is saved.
import Foundation
import Vision
import ImageIO

struct Tile: Encodable {
    let x,y,w,h: Int
    let masks: [Data]
}
struct Output: Encodable {
    let w,h,grid: Int
    let tiles: [Tile]
    let attention: Data?
}
let mode=CommandLine.arguments.dropFirst().first ?? "people"
let grid = mode=="people" ? 160 : 320

@available(macOS 14, *)
func downsample(_ buffer: CVPixelBuffer,heat: Bool=false) -> Data? {
    guard CVPixelBufferGetPixelFormatType(buffer) == kCVPixelFormatType_OneComponent32Float,
          CVPixelBufferLockBaseAddress(buffer,.readOnly) == kCVReturnSuccess else {return nil}
    defer {CVPixelBufferUnlockBaseAddress(buffer,.readOnly)}
    guard let pixels = CVPixelBufferGetBaseAddress(buffer) else {return nil}
    let w = CVPixelBufferGetWidth(buffer), h = CVPixelBufferGetHeight(buffer)
    let stride = CVPixelBufferGetBytesPerRow(buffer)
    var bytes = [UInt8](repeating:0,count:grid*grid)
    var total = 0
    for j in 0..<grid {
        let row = pixels.advanced(by: (2*j+1)*h/(grid*2)*stride).assumingMemoryBound(to:Float.self)
        for i in 0..<grid {
            let v = row[(2*i+1)*w/(grid*2)]
            if v.isFinite && v > (heat ? 0 : 0.05) {bytes[j*grid+i] = UInt8(min(1,v)*255)}
            if v > 0.5 {total += 1}
        }
    }
    return heat || total > 38 ? Data(bytes) : nil
}

@available(macOS 14, *)
func detect(_ image: CGImage) throws -> Output {
    let W=image.width,H=image.height
    var rects=[CGRect(x:0,y:0,width:W,height:H)]
    for f in [0.54,0.30] {
        let s = Int(Double(min(W,H))*f)
        if s<100 {continue}
        let nx=min(9,Int(ceil(Double(W-s)/(Double(s)*0.6))))
        let ny=min(9,Int(ceil(Double(H-s)/(Double(s)*0.6))))
        for j in 0...ny {
            for i in 0...nx {
                rects.append(CGRect(x:i*(W-s)/nx,y:j*(H-s)/ny,width:s,height:s))
            }
        }
    }
    var tiles=[Tile]()
    for rect in rects {
        try autoreleasepool {
            guard let crop=image.cropping(to:rect) else {return}
            let req=VNGeneratePersonInstanceMaskRequest()
            let handler=VNImageRequestHandler(cgImage:crop)
            try handler.perform([req])
            guard let obs=req.results?.first else {return}
            let masks=obs.allInstances.compactMap { id -> Data? in
                guard let m=try? obs.generateScaledMaskForImage(forInstances:IndexSet(integer:id),from:handler) else {return nil}
                return downsample(m)
            }
            if !masks.isEmpty {
                tiles.append(Tile(x:Int(rect.minX),y:Int(rect.minY),w:crop.width,h:crop.height,masks:masks))
            }
        }
    }
    return Output(w:W,h:H,grid:grid,tiles:tiles,attention:attention(image))
}

struct Animal: Encodable {
    let points: [[Double]]
    let eyes: [[Double]]
    let nose: [Double]?
}
struct Region: Encodable {
    let x,y,w,h: Int
    let tags: [String:Float]
}
struct Insight: Encodable {
    let w,h,grid: Int
    var attention: Data?
    var objects=[Data]()
    var people=[Data]()
    var animals=[Animal]()
    var regions=[Region]()
}

@available(macOS 14, *)
func attention(_ image: CGImage) -> Data? {
    let r=VNGenerateAttentionBasedSaliencyImageRequest()
    guard (try? VNImageRequestHandler(cgImage:image).perform([r])) != nil,
          let buffer=r.results?.first?.pixelBuffer else {return nil}
    return downsample(buffer,heat:true)
}

@available(macOS 14, *)
func analyze(_ image: CGImage, _ mode: String) -> Insight {
    let w=image.width,h=image.height
    var result=Insight(w:w,h:h,grid:grid)
    let handler=VNImageRequestHandler(cgImage:image)
    if mode=="regions" {
        // Classify overlapping tiles. Region coordinates refer to the image as displayed.
        let side=max(1,Int(Double(min(w,h))*0.4))
        let nx=min(9,Int(ceil(Double(w-side)/(Double(side)*0.56))))
        let ny=min(9,Int(ceil(Double(h-side)/(Double(side)*0.56))))
        for j in 0...ny {
            for i in 0...nx {
                autoreleasepool {
                    let x=i*(w-side)/max(1,nx),y=j*(h-side)/max(1,ny)
                    guard let crop=image.cropping(to:CGRect(x:x,y:y,width:side,height:side)) else {return}
                    let request=VNClassifyImageRequest()
                    try? VNImageRequestHandler(cgImage:crop).perform([request])
                    var tags=[String:Float]()
                    for tag in request.results ?? [] where tag.confidence>=0.08 {
                        tags[tag.identifier]=tag.confidence
                    }
                    result.regions.append(Region(x:x,y:y,w:side,h:side,tags:tags))
                }
            }
        }
        return result
    }
    let fg=VNGenerateForegroundInstanceMaskRequest()
    try? handler.perform([fg])
    if let obs=fg.results?.first {
        for id in obs.allInstances.prefix(20) {
            if let m=try? obs.generateScaledMaskForImage(forInstances:IndexSet(integer:id),from:handler),
               let data=downsample(m) {result.objects.append(data)}
        }
    }
    if mode=="objects" {
        // The full-frame foreground is often only the model. Query overlapping
        // crops to expose smaller props without selecting the entire frame.
        let cw=max(1,w*2/5),ch=max(1,h*2/5)
        for j in 0...2 {
            for i in 0...2 {
                autoreleasepool {
                    let x=(w-cw)*i/2,y=(h-ch)*j/2
                    guard let crop=image.cropping(to:CGRect(x:x,y:y,width:cw,height:ch)) else {return}
                    let local=VNImageRequestHandler(cgImage:crop)
                    let req=VNGenerateForegroundInstanceMaskRequest()
                    try? local.perform([req])
                    guard let obs=req.results?.first else {return}
                    for id in obs.allInstances.prefix(4) {
                        guard let m=try? obs.generateScaledMaskForImage(forInstances:IndexSet(integer:id),from:local),
                              let d=downsample(m) else {continue}
                        var bytes=[UInt8](repeating:0,count:grid*grid)
                        var border=0,count=0
                        for b in 0..<grid {
                            let v=((2*b+1)*h-2*grid*y)
                            if v<0 || v>=2*grid*ch {continue}
                            for a in 0..<grid {
                                let u=((2*a+1)*w-2*grid*x)
                                if u<0 || u>=2*grid*cw {continue}
                                let px=u/(2*cw),py=v/(2*ch)
                                let value=d[py*grid+px]
                                bytes[b*grid+a]=value
                                if value>112 {
                                    count+=1
                                    if (x>0 && px<4) || (y>0 && py<4) || (x+cw<w && px>=grid-4) || (y+ch<h && py>=grid-4) {border+=1}
                                }
                            }
                        }
                        if count>100 && border<12 {result.objects.append(Data(bytes))}
                    }
                }
            }
        }
    }
    if mode=="animals" {
        let r=VNDetectAnimalBodyPoseRequest()
        try? handler.perform([r])
        for pose in r.results ?? [] {
            guard let points=try? pose.recognizedPoints(.all) else {continue}
            func location(_ pt: VNRecognizedPoint) -> [Double]? {
                guard pt.confidence>0.32 else {return nil}
                return [pt.location.x,1-pt.location.y]
            }
            let eyes=[points[.leftEye],points[.rightEye]].compactMap{$0}.compactMap(location)
            let visible=points.values.compactMap(location)
            if visible.count>=3 {
                result.animals.append(Animal(points:visible,eyes:eyes,nose:points[.nose].flatMap(location)))
            }
        }
    } else {
        let p=VNGeneratePersonInstanceMaskRequest()
        try? handler.perform([p])
        if let obs=p.results?.first {
            for id in obs.allInstances {
                if let m=try? obs.generateScaledMaskForImage(forInstances:IndexSet(integer:id),from:handler),
                   let data=downsample(m) {result.people.append(data)}
            }
        }
        result.attention=attention(image)
    }
    return result
}

if #available(macOS 14, *) {
    let data=FileHandle.standardInput.readDataToEndOfFile()
    guard let source=CGImageSourceCreateWithData(data as CFData,nil),
          let props=CGImageSourceCopyPropertiesAtIndex(source,0,nil) as? [CFString:Any],
          let w=props[kCGImagePropertyPixelWidth] as? Int, let h=props[kCGImagePropertyPixelHeight] as? Int,
          w<=1920,h<=1920,let image=CGImageSourceCreateImageAtIndex(source,0,nil) else {exit(2)}
    do {
        let data = mode=="people" ? try JSONEncoder().encode(detect(image)) : try JSONEncoder().encode(analyze(image,mode))
        FileHandle.standardOutput.write(data)
    }
    catch {exit(3)}
} else {exit(4)}
