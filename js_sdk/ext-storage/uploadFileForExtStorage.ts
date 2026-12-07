type StorageProvider = 'unicloud' | 'extStorage'
type UploadParameters = { cloudPath: string; domain: string }
type UploadResult = { cloudPath: string; fileID: string; fileURL: string }
type UploadPolicy = UploadResult & { uploadFileOptions: Omit<UniApp.UploadFileOption, 'filePath'> }
type StorageOptions = {
	provider?: StorageProvider
	domain?: string
	fileID2fileURL?: boolean
	uploadFileOptions?: (params: UploadParameters) => Promise<UploadPolicy>
}
type UploadOptions = UniCloudNamespace.UploadFileOptions & { provider?: StorageProvider }
type TempUrlOptions = UniCloudNamespace.GetTempFileURLOptions & { provider?: StorageProvider }
type DeleteOptions = UniCloudNamespace.DeleteFileOptions & { provider?: StorageProvider }

declare global {
	namespace UniCloudNamespace {
		interface UniCloud {
			setCloudStorage(options?: Pick<StorageOptions, 'domain' | 'fileID2fileURL'> & { provider?: StorageProvider | null }): void
		}
	}
}

/**
 * 设置 uniCloud.uploadFile 默认上传到扩展存储
 * @param {String} provider 云储存供应商
 * 	@value unicloud				内置存储
 * 	@value extStorage 		扩展存储
 * @param {String} domain 自定义域名，仅扩展存储有效
 * @param {Boolean} fileID2fileURL 是否将fileID转为fileURL
 * @param {Function} uploadFileOptions 获取上传参数的函数，仅扩展存储有效
 */
function init(options: StorageOptions = {}) {
	let {
		provider: defaultProvider,
	} = options;
	let originalDefaultProvider = defaultProvider;
	let extStorage = new ExtStorage(options);

	const uploadFile = uniCloud.uploadFile;
	uniCloud.uploadFile = (options: UploadOptions) => {
		return (options?.provider ?? defaultProvider) === 'extStorage' ? extStorage.uploadFile(options) : uploadFile(options)
	}

	const getTempFileURL = uniCloud.getTempFileURL;
	uniCloud.getTempFileURL = (options: TempUrlOptions) => {
		return (options?.provider ?? defaultProvider) === 'extStorage' ? extStorage.getTempFileURL(options) : getTempFileURL(options)
	}

	const deleteFile = uniCloud.deleteFile;
	uniCloud.deleteFile = (options: DeleteOptions) => {
		return (options?.provider ?? defaultProvider) === 'extStorage' ? extStorage.deleteFile(options) : deleteFile(options)
	}

	uniCloud.setCloudStorage = (data={}) => {
		let {
			provider,
			domain,
			fileID2fileURL,
		} = data;
		if (provider === null) {
			defaultProvider = originalDefaultProvider;
		} else if (provider) {
			defaultProvider = provider;
		}
		if (domain) extStorage.domain = domain;
		if (fileID2fileURL) extStorage.fileID2fileURL = fileID2fileURL;
	}

}

export default {
	init
}

class ExtStorage {
	private readonly uploadFileOptions: StorageOptions['uploadFileOptions']
	domain: string
	fileID2fileURL: boolean

	constructor(data: StorageOptions = {}) {
		let {
			uploadFileOptions,
			domain = '',
			fileID2fileURL = false
		} = data;
		this.uploadFileOptions = uploadFileOptions;
		this.domain = domain;
		this.fileID2fileURL = fileID2fileURL;
	}

	// 上传文件
	uploadFile(options: UploadOptions) {
		let {
			filePath,
			cloudPath,
		} = options;
		const promiseRes = new Promise<UploadResult>(async (resolve, reject) => {
			try {
				if (!this.uploadFileOptions) throw new Error('缺少扩展存储上传参数配置')
				const uploadFileOptionsRes = await this.uploadFileOptions({
					cloudPath,
					domain: this.domain
				});
				const uploadTask = uni.uploadFile({
					...uploadFileOptionsRes.uploadFileOptions, // 上传文件所需参数
					filePath, // 本地文件路径
					success: () => {
						const res = {
							cloudPath: uploadFileOptionsRes.cloudPath, // 文件云端路径
							fileID: uploadFileOptionsRes.fileID, // 文件ID
							fileURL: uploadFileOptionsRes.fileURL, // 文件URL（如果是私有权限，则此URL是无法直接访问的）
						};
						if (this.fileID2fileURL) {
							res.fileID = `https://${this.domain}/${res.cloudPath}`;
						}
						if (typeof options.success === "function") options.success(res);
						resolve(res);
					},
					fail: (err) => {
						options.fail?.(err as UniCloudNamespace.GeneralCallbackResult);
						reject(err);
					},
					complete: () => {
						(options.complete as (() => void) | undefined)?.();
					}
				});
				// 监听上传进度
				uploadTask.onProgressUpdate((progressEvent) => {
					if (typeof options.onUploadProgress === "function") {
						const total = progressEvent.totalBytesExpectedToSend;
						const loaded = progressEvent.totalBytesSent;
						const progress = Math.round(loaded * 100 / total);
						const progressInfo = {
							total,
							loaded,
							progress
						};
						options.onUploadProgress(progressInfo);
					}
				});
			} catch (err) {
				options.fail?.(err as UniCloudNamespace.GeneralCallbackResult);
				reject(err);
				(options.complete as (() => void) | undefined)?.();
			}
		});
		promiseRes.catch(() => {

		});
		return promiseRes;
	}

	// 获取临时文件下载地址
	getTempFileURL(options: TempUrlOptions) {
		let {
			fileList
		} = options;

		return new Promise<UniCloudNamespace.GetTempFileURLResult>((resolve) => {
			let res = {
				fileList: fileList.map((item: string) => {
					let cloudPath = getCloudPath(item);
					return {
						fileID: item,
						tempFileURL: `https://${this.domain}/${cloudPath}`
					}
				})
			}
			if (typeof options.success === "function") options.success(res);
			resolve(res);
			(options.complete as (() => void) | undefined)?.();
		});
	}

	// 删除文件
	deleteFile(options: DeleteOptions) {
		// 扩展存储不允许前端删除文件（故此处直接返回）
		return new Promise<UniCloudNamespace.DeleteFileResult>((resolve) => {
			let res = {
				fileList: []
			};
			if (typeof options.success === "function") options.success(res);
			resolve(res);
			(options.complete as (() => void) | undefined)?.();
		});
	}

}

function getCloudPath(cloudPath: string) {
	const qiniuPrefix = 'qiniu://';
	if (cloudPath.indexOf(qiniuPrefix) === 0) {
		cloudPath = cloudPath.substring(qiniuPrefix.length);
	} else if (cloudPath.indexOf('http://') === 0 || cloudPath.indexOf('https://') === 0) {
		let startIndex = cloudPath.indexOf('://') + 3;
		startIndex = cloudPath.indexOf('/', startIndex);
		let endIndex = cloudPath.indexOf('?') === -1 ? cloudPath.length : cloudPath.indexOf('?');
		endIndex = cloudPath.indexOf('#') !== -1 && cloudPath.indexOf('#') < endIndex ? cloudPath.indexOf('#') : endIndex;
		cloudPath = cloudPath.substring(startIndex + 1, endIndex);
	}
	return cloudPath
}
