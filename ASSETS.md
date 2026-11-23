# Ảnh và quyền sử dụng

Mười ảnh PNG dưới `public/images/` được tạo riêng cho dự án bằng công cụ ImageGen tích hợp của OpenAI. Không lấy ảnh đối thủ, không dùng ảnh stock sai món, không chứa logo/chữ/huy hiệu giả. Đây là **ảnh AI minh họa**, không phải ảnh lô hàng thực tế. Việc sử dụng thương mại theo điều khoản áp dụng của OpenAI; cần đối chiếu hàng thật trước khi xuất bản để bán hàng thật.

| File            | Nội dung                                                 |
| --------------- | -------------------------------------------------------- |
| `hero.png`      | Thịt bò sống chia hộp, nấm, cải, gạo, gia vị trên bàn gỗ |
| `kit-three.png` | Ba bộ nguyên liệu cho gói ba bữa Việt                    |
| `kit-five.png`  | Năm hộp kit, rau củ và các thành phần chia riêng         |
| `kit-open.png`  | Cận cảnh hộp kit mở, thịt/rau/gạo và hai túi gia vị      |
| `bo-nam.png`    | Thành phẩm cơm bò xào nấm, rau cải và cà rốt             |
| `bun-bo.png`    | Thành phẩm bún bò Huế với thịt bò và rau thơm            |
| `ga-gung.png`   | Thành phẩm gà kho gừng, cơm và cải                       |
| `ca-chua.png`   | Thành phẩm cá sốt cà chua, cơm và bông cải               |
| `dau-hu.png`    | Thành phẩm đậu hũ om nấm, cơm và rau                     |
| `tom.png`       | Thành phẩm cơm tôm xào rau củ                            |

Tạo bằng chế độ built-in ImageGen; ảnh gốc được sao chép vào repo, không phụ thuộc thư mục generated_images của máy tác giả. Biến thể ít cơm/ít gừng dùng ảnh cùng món làm minh họa; số phần/định lượng chính xác lấy từ dữ liệu công thức. Bộ kit và ảnh thành phẩm được chú thích riêng trên trang.

## Prompt đã dùng

**hero:** A photorealistic editorial food photograph for a Vietnamese home meal-kit brand. Landscape 3:2. On a light oak table with a natural linen cloth: neatly portioned raw sliced beef in a small clear square food container, broccoli, carrots, oyster mushrooms, bok choy, cherry tomatoes, uncooked rice in a small kraft pouch, two clear little sauce sachets, a wooden cutting board and cooking chopsticks. Natural informal arrangement, rich fresh greens, soft daylight from left window, realistic fresh food texture. Healthy, warm, calm and appetizing. Overhead three-quarter camera angle. No text, no logos, no watermark, no graphic overlays. This shows raw meal kit ingredients to cook at home.

**bo-nam:** Photorealistic Vietnamese home cooking editorial food photo, landscape 4:3. One ceramic plate of steamed jasmine rice, stir-fried thin beef with oyster mushrooms, carrot and bok choy. Individual home-cooked serving on light oak tabletop, linen napkin, natural window light, realistic appetizing textures, muted ceramic, warm whites and fresh greens. No text, no logos, no watermark.

**bun-bo:** Photorealistic editorial food photo, landscape 4:3. Vietnamese bun bo Hue in a ceramic bowl: thick round rice noodles, thin cooked beef slices, lemongrass red broth, herbs, onion, lime on the side. Light oak tabletop, natural linen, soft window light. True to Vietnamese dish, appetizing real food textures. No text, no watermark, no logos.

**ga-gung:** Photorealistic Vietnamese home cooking editorial food photo, landscape 4:3. Ceramic plate with ginger braised chicken pieces, steamed jasmine rice and sauteed green bok choy. Light oak table and linen, soft natural window daylight, warm whites fresh greens realistic homemade delicious food. No words logos or watermark.

**ca-chua:** Photorealistic Vietnamese home cooking editorial photo landscape 4:3. Golden pan-fried fish fillet in fresh tomato sauce served with steamed white rice and green broccoli on a ceramic plate. Pale oak table, linen cloth, natural window light, honest texture, appetizing Vietnamese home meal. No text logo or watermark.

**dau-hu:** Photorealistic Vietnamese food editorial photo landscape 4:3. Tofu cubes and mixed mushrooms braised in light soy sauce with bok choy, served with steamed rice, in matte ceramic bowl on pale oak table with linen. Natural window light, realistic appetizing healthy home-cooked food. No text watermark logos.

**tom:** Photorealistic Vietnamese home meal editorial photo landscape 4:3. Stir fried peeled shrimp with broccoli carrot and bell pepper served beside white jasmine rice on ceramic plate, pale oak table, linen napkin, warm natural window light, fresh realistic textures. No text logos watermark.

**kit-open:** Photorealistic product editorial photo landscape 3:2. Open unbranded rectangular kraft meal kit box on pale oak table. Inside separately portioned raw beef, fresh oyster mushrooms and bok choy in transparent food boxes, dry rice packet, two small clear sealed sauce sachets lying beside box. Linen cloth, natural daylight, realistic packaging practical home cooking kit. No letters no words no logos no watermarks.

**kit-three:** Photorealistic meal kit product photography landscape 4:3. Three unbranded kraft boxes on light oak table, one open showing individually portioned raw beef, mushrooms, greens, dry rice and little sauce sachets; beside them small ingredient trays with chicken ginger and fish tomatoes suggesting three Vietnamese dinners. Natural green produce and linen, soft window light. Real food kit to cook at home. No letters no words no logos no watermarks.

**kit-five:** Photorealistic meal kit product editorial photo landscape 4:3. Five unbranded kraft meal kit boxes stacked in a low practical arrangement on a light oak kitchen counter, two open with fresh separately packed vegetables, shrimp, tofu, rice sachets, small clear sauce pouches. Fresh bok choy carrots mushrooms nearby, linen and natural window light. Realistic, warm, natural colors. No text logos or watermarks.

Wordmark và favicon SVG là nét hình học viết trong mã nguồn. Không dùng thư viện biểu tượng bên ngoài.

## Minh họa khảo sát ngày 23/11/2026

public/images/quiz-people.png: atlas 4 × 3, 12 nhân vật minh họa gốc cho giới tính, tuổi, sinh hoạt và vóc dáng mặc quần áo thường. Tạo bằng công cụ ImageGen built-in; không sao chép Eatr. Prompt nguyên văn tại [docs/quiz-asset-prompt.txt](docs/quiz-asset-prompt.txt), cũng đã nhúng PNG tEXt bằng Impeccable embed-prompt. Nền alpha được giữ; CSS chỉ chọn ô và cắt vùng hiển thị, không chỉnh pixel nguồn. Ảnh món trong màn chuyển tiếp dùng lại dau-hu.png với provenance đã ghi ở trên.

Sau review, các màn vóc dáng dùng public/images/quiz-body-types.png riêng: atlas 4 × 4 gồm hàng hiện tại nam/nữ và hàng mong muốn nam/nữ, minh họa người lớn mặc áo/quần thường, nhãn và hình tương ứng. Prompt nguyên văn trong docs/quiz-body-asset-prompt.txt và đã nhúng PNG tEXt. quiz-people.png chỉ còn được dùng cho giới tính, tuổi, giấc ngủ và nước uống. Mười ảnh món/kit có sẵn cũng đã được nhúng đúng các prompt nguyên văn ghi ở mục trên; quét cuối 12 raster, 0 thiếu. Không đổi pixel ảnh món khi bổ sung metadata.
